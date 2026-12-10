// Calendar rules, ported from the Okie Motor card's calendar (okie-feeds.js date logic,
// see docs/owlet/okie-calendar-reference.md). Pure: no React, no storage.
//
// Entries come from two layers that stay separate: the log (sleep, feeds, diapers) and
// planned CalendarItems (appointments, vaccinations, other). Nothing here counts anything.

import { activeEvents, endOf } from "./events";
import { addDays, addMonths, DAY, HOUR, ms, startOfDay, startOfMonth, startOfWeek } from "./time";
import type { BabyEvent, CalendarItem } from "./types";

export type CalView = "day" | "week" | "month" | "year";
export const CAL_VIEWS: CalView[] = ["day", "week", "month", "year"];

/** Colour groups. Plans first: they are rare and matter most, so they win the dot slots. */
export type CalKind = "plan" | "sleep" | "feed" | "diaper";
export const KIND_ORDER: CalKind[] = ["plan", "sleep", "feed", "diaper"];

export type CalSource = { type: "event"; event: BabyEvent } | { type: "item"; item: CalendarItem };

export interface CalEntry {
  key: string;
  kind: CalKind;
  start: number;
  /** Exclusive. Equal to start for a moment in time (a diaper, a bottle). */
  end: number;
  allDay: boolean;
  source: CalSource;
}

const kindOfEvent = (e: BabyEvent): CalKind =>
  e.type === "sleep" ? "sleep" : e.type === "diaper" ? "diaper" : "feed";

export function calendarEntries(events: BabyEvent[], items: CalendarItem[], now: number): CalEntry[] {
  const out: CalEntry[] = [];
  for (const e of activeEvents(events)) {
    const start = ms(e.startAt);
    if (start > now + 60_000) continue;
    out.push({ key: `e:${e.id}`, kind: kindOfEvent(e), start, end: Math.max(start, endOf(e, now)), allDay: false, source: { type: "event", event: e } });
  }
  for (const i of items) {
    if (i.deletedAt !== null) continue;
    const start = ms(i.startAt);
    // All-day: endAt is the exclusive midnight after the last day; null means one day.
    const end = i.allDay ? (i.endAt ? Math.max(ms(i.endAt), addDays(startOfDay(start), 1)) : addDays(startOfDay(start), 1)) : i.endAt ? Math.max(start, ms(i.endAt)) : start;
    out.push({ key: `i:${i.id}`, kind: "plan", start: i.allDay ? startOfDay(start) : start, end, allDay: i.allDay, source: { type: "item", item: i } });
  }
  return out;
}

/** An entry belongs to a day if it overlaps it; a moment belongs to the day it happened. */
export function onDay(e: CalEntry, dayStart: number): boolean {
  const dayEnd = addDays(dayStart, 1);
  if (e.end === e.start) return e.start >= dayStart && e.start < dayEnd;
  return e.start < dayEnd && e.end > dayStart;
}

const sortEntries = (a: CalEntry, b: CalEntry) =>
  Number(b.allDay) - Number(a.allDay) || a.start - b.start || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);

/** All-day first, then by start. */
export function entriesOnDay(entries: CalEntry[], dayStart: number): CalEntry[] {
  return entries.filter((e) => onDay(e, dayStart)).sort(sortEntries);
}

/** Up to 3 dots, one per colour group present, plans first. */
export function dayDots(dayEntries: CalEntry[]): CalKind[] {
  return KIND_ORDER.filter((k) => dayEntries.some((e) => e.kind === k)).slice(0, 3);
}

// ---------------------------------------------------------------- periods

export function yearStart(t: number): number {
  return new Date(new Date(t).getFullYear(), 0, 1).getTime();
}

export function periodStart(view: CalView, t: number): number {
  if (view === "day") return startOfDay(t);
  if (view === "week") return startOfWeek(t);
  if (view === "month") return startOfMonth(t);
  return yearStart(t);
}

export function stepPeriod(view: CalView, t: number, n: number): number {
  const s = periodStart(view, t);
  if (view === "day") return addDays(s, n);
  if (view === "week") return addDays(s, 7 * n);
  if (view === "month") return addMonths(s, n);
  return new Date(new Date(s).getFullYear() + n, 0, 1).getTime();
}

/** The 42 days (6 weeks, Monday first) of a month grid. */
export function monthGrid(t: number): number[] {
  const first = startOfWeek(startOfMonth(t));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

/** The days a view needs entries for. The month reads 14 days past the grid for its list. */
export function viewRange(view: CalView, anchor: number): { from: number; to: number } {
  const s = periodStart(view, anchor);
  if (view === "month") {
    const g = monthGrid(s);
    return { from: g[0], to: addDays(g[41], 15) };
  }
  return { from: s, to: stepPeriod(view, s, 1) };
}

/**
 * The selected day when a period is chosen: today if the period holds it, otherwise its
 * first day (Okie's monthSel/weekSel).
 */
export function selectionFor(view: CalView, periodFirst: number, today: number): number {
  const s = periodStart(view, periodFirst);
  const e = stepPeriod(view, s, 1);
  return today >= s && today < e ? today : startOfDay(s);
}

export interface StripItem {
  start: number;
  label: string;
  /** Extra tag shown beside the active item ("DEC", "2026"). */
  sub: string;
  active: boolean;
  /** The period that contains now (gets the dot), which may differ from the active one. */
  today: boolean;
}

const fmt = (locale: string | undefined, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, o);
const up = (s: string) => s.replace(/\.$/, "").toUpperCase();

export function stripLabel(view: CalView, start: number, active: boolean, locale?: string): { label: string; sub: string } {
  const d = new Date(start);
  if (view === "day") {
    return {
      label: `${up(fmt(locale, { weekday: "short" }).format(d))} ${d.getDate()}`,
      sub: up(fmt(locale, { month: "short" }).format(d)),
    };
  }
  if (view === "week") {
    const last = new Date(addDays(start, 6));
    const m1 = up(fmt(locale, { month: "short" }).format(d));
    const m2 = up(fmt(locale, { month: "short" }).format(last));
    return { label: m1 === m2 ? `${m1} ${d.getDate()}–${last.getDate()}` : `${m1} ${d.getDate()} – ${m2} ${last.getDate()}`, sub: "" };
  }
  if (view === "month") {
    const name = up(fmt(locale, { month: "long" }).format(d));
    return { label: d.getMonth() === 0 && !active ? `${name} ${d.getFullYear()}` : name, sub: String(d.getFullYear()) };
  }
  return { label: String(d.getFullYear()), sub: "" };
}

/** Periods around `base` for the header strip. */
export function periodStrip(view: CalView, base: number, anchor: number, now: number, before: number, after: number, locale?: string): StripItem[] {
  const b = periodStart(view, base);
  const active = periodStart(view, anchor);
  const cur = periodStart(view, now);
  const out: StripItem[] = [];
  for (let i = -before; i <= after; i++) {
    const s = stepPeriod(view, b, i);
    const on = s === active;
    out.push({ start: s, ...stripLabel(view, s, on, locale), active: on, today: s === cur });
  }
  return out;
}

/** How many periods the strip shows on each side of its base. */
export const STRIP_SPAN: Record<CalView, [number, number]> = {
  day: [60, 120],
  week: [26, 78],
  month: [24, 60],
  year: [10, 20],
};

// ---------------------------------------------------------------- lists

export interface AgendaDay {
  day: number;
  entries: CalEntry[];
}

/** The picked day (always, even empty), then the following days that have entries. */
export function agendaDays(entries: CalEntry[], sel: number, spanDays = 45, maxEntries = 60): AgendaDay[] {
  const out: AgendaDay[] = [{ day: sel, entries: entriesOnDay(entries, sel) }];
  let count = out[0].entries.length;
  for (let i = 1; i < spanDays && count < maxEntries; i++) {
    const d = addDays(sel, i);
    const list = entriesOnDay(entries, d);
    if (list.length === 0) continue;
    out.push({ day: d, entries: list });
    count += list.length;
  }
  return out;
}

/** Every day of the period, empty ones included (the week view). */
export function periodDays(entries: CalEntry[], from: number, days: number): AgendaDay[] {
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(from, i);
    return { day: d, entries: entriesOnDay(entries, d) };
  });
}

// ---------------------------------------------------------------- day grid

export const HOUR_PX = 52;
/** A block is never shorter than 24 px, so short entries take that much room when laying out. */
const MIN_BLOCK_MS = (24 / HOUR_PX) * HOUR;

/** Side-by-side columns for timed entries that overlap on screen (per overlap cluster). */
export function layoutColumns(timed: CalEntry[], dayStart: number): Map<string, { col: number; cols: number }> {
  const dayEnd = dayStart + 2 * DAY; // generous: only the visual end matters
  const items = timed
    .map((e) => {
      const s = Math.max(e.start, dayStart);
      return { key: e.key, s, e: Math.min(Math.max(e.end, s + MIN_BLOCK_MS), dayEnd) };
    })
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const out = new Map<string, { col: number; cols: number }>();
  let cluster: { key: string; col: number }[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const cols = colEnds.length;
    for (const c of cluster) out.set(c.key, { col: c.col, cols });
    cluster = [];
    colEnds = [];
  };
  for (const it of items) {
    if (it.s >= clusterEnd && cluster.length) flush();
    let col = colEnds.findIndex((end) => end <= it.s);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(it.e);
    } else colEnds[col] = it.e;
    cluster.push({ key: it.key, col });
    clusterEnd = Math.max(clusterEnd === -Infinity ? it.e : clusterEnd, it.e);
  }
  if (cluster.length) flush();
  return out;
}

/** Days of the year that hold entries, as day starts. */
export function daysWithEntries(entries: CalEntry[], from: number, to: number, kinds?: CalKind[]): Set<number> {
  const set = new Set<number>();
  for (const e of entries) {
    if (kinds && !kinds.includes(e.kind)) continue;
    if (e.end <= from && e.start < from) continue;
    if (e.start >= to) continue;
    let d = startOfDay(Math.max(e.start, from));
    const last = e.end === e.start ? d : startOfDay(Math.min(e.end - 1, to - 1));
    for (; d <= last; d = addDays(d, 1)) set.add(d);
  }
  return set;
}
