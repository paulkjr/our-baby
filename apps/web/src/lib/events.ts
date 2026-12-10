// Pure event logic: constructors, timers, edits, soft delete and labels.
// Every mutation returns a new array; nothing is ever removed outright.

import type {
  BabyEvent,
  BottleContent,
  BottleEvent,
  BreastSegment,
  BreastfeedEvent,
  Category,
  DiaperColor,
  DiaperConsistency,
  DiaperEvent,
  DiaperKind,
  EventType,
  Side,
  SleepEvent,
  SleepKind,
} from "./types";
import { DAY, formatDuration, iso, ms } from "./time";
import { MAX_BOTTLE_ML, type Units } from "./units";

export { MAX_BOTTLE_ML };

export interface Meta {
  id: string;
  babyId: string;
  by: string;
  now: number;
  source?: BabyEvent["source"];
  note?: string;
}

function base(meta: Meta, startAt: number, endAt: number | null) {
  return {
    id: meta.id,
    babyId: meta.babyId,
    startAt: iso(startAt),
    endAt: endAt === null ? null : iso(endAt),
    note: meta.note ?? "",
    createdBy: meta.by,
    updatedBy: meta.by,
    createdAt: iso(meta.now),
    updatedAt: iso(meta.now),
    version: 1,
    deletedAt: null,
    source: meta.source ?? "manual",
  };
}

export function newBottle(meta: Meta, at: number, amountMl: number, content: BottleContent): BottleEvent {
  return { ...base(meta, at, null), type: "bottle", detail: { amountMl: clampMl(amountMl), content } };
}

export function newDiaper(
  meta: Meta,
  at: number,
  kind: DiaperKind,
  extra: { color?: DiaperColor | null; consistency?: DiaperConsistency | null; rash?: boolean } = {},
): DiaperEvent {
  return {
    ...base(meta, at, null),
    type: "diaper",
    detail: { kind, color: extra.color ?? null, consistency: extra.consistency ?? null, rash: extra.rash ?? false },
  };
}

export function newSleep(meta: Meta, startAt: number, endAt: number | null, kind: SleepKind): SleepEvent {
  return { ...base(meta, startAt, endAt), type: "sleep", detail: { kind } };
}

export function newBreastfeed(meta: Meta, segments: BreastSegment[]): BreastfeedEvent {
  const first = segments[0];
  const last = segments[segments.length - 1];
  return {
    ...base(meta, ms(first.startAt), last.endAt === null ? null : ms(last.endAt)),
    type: "breastfeed",
    detail: { segments },
  };
}

/** Manual breastfeed entry: first side for leftMin/rightMin minutes, then the other. */
export function breastSegmentsFromMinutes(start: number, firstSide: Side, firstMin: number, secondMin: number): BreastSegment[] {
  const segs: BreastSegment[] = [];
  let t = start;
  if (firstMin > 0) {
    segs.push({ side: firstSide, startAt: iso(t), endAt: iso(t + firstMin * 60_000) });
    t += firstMin * 60_000;
  }
  if (secondMin > 0) {
    segs.push({ side: other(firstSide), startAt: iso(t), endAt: iso(t + secondMin * 60_000) });
  }
  if (segs.length === 0) segs.push({ side: firstSide, startAt: iso(start), endAt: iso(start + 60_000) });
  return segs;
}

export const other = (s: Side): Side => (s === "L" ? "R" : "L");

/** Range check only: no rounding, so an amount entered as 4 fl oz keeps its exact ml value. */
export function clampMl(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(MAX_BOTTLE_ML, Math.max(0, v));
}

export const isActive = (e: BabyEvent) => e.deletedAt === null;
export const activeEvents = (events: BabyEvent[]) => events.filter(isActive);

export function runningOf(events: BabyEvent[], type: "sleep"): SleepEvent | null;
export function runningOf(events: BabyEvent[], type: "breastfeed"): BreastfeedEvent | null;
export function runningOf(events: BabyEvent[], type: "sleep" | "breastfeed"): BabyEvent | null {
  return events.find((e) => e.type === type && e.endAt === null && isActive(e)) ?? null;
}

/** Effective end: endAt, or now for a running timer, or startAt for point events. */
export function endOf(e: BabyEvent, now: number): number {
  if (e.endAt !== null) return ms(e.endAt);
  if (e.type === "sleep" || e.type === "breastfeed") return Math.max(ms(e.startAt), now);
  return ms(e.startAt);
}

export function breastDurations(e: BreastfeedEvent, now: number): Record<Side, number> {
  const out: Record<Side, number> = { L: 0, R: 0 };
  for (const s of e.detail.segments) {
    const end = s.endAt === null ? now : ms(s.endAt);
    out[s.side] += Math.max(0, end - ms(s.startAt));
  }
  return out;
}

export function currentSide(e: BreastfeedEvent): Side {
  return e.detail.segments[e.detail.segments.length - 1].side;
}

/** Side to offer next: the opposite of the side the last feed ended on. */
export function nextBreastSide(events: BabyEvent[]): Side {
  const last = activeEvents(events)
    .filter((e): e is BreastfeedEvent => e.type === "breastfeed")
    .sort((a, b) => ms(b.startAt) - ms(a.startAt))[0];
  return last ? other(currentSide(last)) : "L";
}

export function inferSleepKind(t: number): SleepKind {
  const h = new Date(t).getHours();
  return h >= 19 || h < 6 ? "night" : "nap";
}

// ---------- mutations (pure) ----------

function touch<T extends BabyEvent>(e: T, by: string, now: number): T {
  return { ...e, version: e.version + 1, updatedBy: by, updatedAt: iso(now) };
}

export function addEvent(events: BabyEvent[], e: BabyEvent): BabyEvent[] {
  return [...events, e];
}

export function updateEvent(
  events: BabyEvent[],
  id: string,
  update: (e: BabyEvent) => BabyEvent,
  by: string,
  now: number,
): BabyEvent[] {
  return events.map((e) => (e.id === id ? touch(update(e), by, now) : e));
}

export function softDelete(events: BabyEvent[], id: string, by: string, now: number): BabyEvent[] {
  return events.map((e) => (e.id === id && e.deletedAt === null ? { ...touch(e, by, now), deletedAt: iso(now) } : e));
}

export function restore(events: BabyEvent[], id: string, by: string, now: number): BabyEvent[] {
  return events.map((e) => (e.id === id && e.deletedAt !== null ? { ...touch(e, by, now), deletedAt: null } : e));
}

/** Starts a sleep timer unless one is already running (then returns events unchanged). */
export function startSleep(events: BabyEvent[], meta: Meta, kind: SleepKind, startAt = meta.now): BabyEvent[] {
  if (runningOf(events, "sleep")) return events;
  return addEvent(events, newSleep({ ...meta, source: "timer" }, Math.min(startAt, meta.now), null, kind));
}

export function startBreast(events: BabyEvent[], meta: Meta, side: Side): BabyEvent[] {
  if (runningOf(events, "breastfeed")) return events;
  return addEvent(
    events,
    newBreastfeed({ ...meta, source: "timer" }, [{ side, startAt: iso(meta.now), endAt: null }]),
  );
}

/** Closes the open breast segment at `now` and opens one on the other side. */
export function switchSide(events: BabyEvent[], id: string, by: string, now: number): BabyEvent[] {
  return updateEvent(
    events,
    id,
    (e) => {
      if (e.type !== "breastfeed" || e.endAt !== null) return e;
      const segs = e.detail.segments.map((s) => (s.endAt === null ? { ...s, endAt: iso(Math.max(now, ms(s.startAt))) } : s));
      const side = other(segs[segs.length - 1].side);
      return { ...e, detail: { segments: [...segs, { side, startAt: iso(now), endAt: null }] } };
    },
    by,
    now,
  );
}

/** Stops a running sleep or breastfeed timer at `now` (never before its start, never over 24h). */
export function stopTimer(events: BabyEvent[], id: string, by: string, now: number): BabyEvent[] {
  return updateEvent(
    events,
    id,
    (e) => {
      if (e.endAt !== null) return e;
      const start = ms(e.startAt);
      const end = Math.min(Math.max(now, start), start + DAY - 60_000);
      if (e.type === "breastfeed") {
        const segments = e.detail.segments.map((s) => (s.endAt === null ? { ...s, endAt: iso(Math.max(end, ms(s.startAt))) } : s));
        return { ...e, endAt: iso(end), detail: { segments } };
      }
      if (e.type === "sleep") return { ...e, endAt: iso(end) };
      return e;
    },
    by,
    now,
  );
}

// ---------- labels ----------

export const categoryOf = (t: EventType): Category =>
  t === "bottle" || t === "breastfeed" ? "feeding" : t === "sleep" ? "sleep" : "diaper";

export const CONTENT_LABEL: Record<BottleContent, string> = {
  formula: "Formula",
  breast_milk: "Breast milk",
  mixed: "Mixed",
};

export const DIAPER_LABEL: Record<DiaperKind, string> = { wet: "Wet", dirty: "Dirty", both: "Wet + dirty" };

export function eventTitle(e: BabyEvent): string {
  switch (e.type) {
    case "bottle":
      return "Bottle";
    case "breastfeed":
      return "Breastfeed";
    case "sleep":
      return e.detail.kind === "night" ? "Night sleep" : "Nap";
    case "diaper":
      return "Diaper";
  }
}

export function eventDetail(e: BabyEvent, now: number, u: Units): string {
  switch (e.type) {
    case "bottle":
      return `${u.volume(e.detail.amountMl)} · ${CONTENT_LABEL[e.detail.content]}`;
    case "breastfeed": {
      const d = breastDurations(e, now);
      const parts: string[] = [];
      if (d.L > 0) parts.push(`L ${formatDuration(d.L)}`);
      if (d.R > 0) parts.push(`R ${formatDuration(d.R)}`);
      return e.endAt === null ? `Feeding now · ${currentSide(e) === "L" ? "Left" : "Right"}` : parts.join(" · ");
    }
    case "sleep":
      return e.endAt === null ? "Sleeping now" : formatDuration(endOf(e, now) - ms(e.startAt));
    case "diaper": {
      const bits = [DIAPER_LABEL[e.detail.kind]];
      if (e.detail.consistency) bits.push(cap(e.detail.consistency));
      if (e.detail.color) bits.push(cap(e.detail.color));
      if (e.detail.rash) bits.push("Rash");
      return bits.join(" · ");
    }
  }
}

/** Short right-aligned value for list rows. */
export function eventValue(e: BabyEvent, now: number, u: Units): string {
  switch (e.type) {
    case "bottle":
      return u.volume(e.detail.amountMl);
    case "breastfeed": {
      const d = breastDurations(e, now);
      return formatDuration(d.L + d.R);
    }
    case "sleep":
      return formatDuration(endOf(e, now) - ms(e.startAt));
    case "diaper":
      return e.detail.kind === "both" ? "Both" : cap(e.detail.kind);
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
