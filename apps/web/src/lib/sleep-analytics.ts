// Layer 3: calculated sleep analytics. Pure functions over the recorded log only
// (layer 1); Owlet data never enters these numbers. Days are local midnight to
// midnight, and sleep that crosses midnight counts on each day for the minutes it
// spent there (see dayStats).

import { activeEvents, endOf } from "./events";
import { dayStats, type DayStats } from "./stats";
import { addDays, daysBetween, ms, overlapMs, startOfDay } from "./time";
import type { BabyEvent, SleepEvent, SleepKind } from "./types";

export const isSleep = (e: BabyEvent): e is SleepEvent => e.type === "sleep";

/** Active sleeps overlapping [from, to), newest first. */
export function sleepsOverlapping(events: BabyEvent[], from: number, to: number, now: number): SleepEvent[] {
  return activeEvents(events)
    .filter(isSleep)
    .filter((e) => ms(e.startAt) < to && endOf(e, now) > from && ms(e.startAt) <= now)
    .sort((a, b) => ms(b.startAt) - ms(a.startAt));
}

export interface DayEntry {
  day: number;
  stats: DayStats;
}

export interface PeriodSummary {
  /** Days of the period up to today (future days are left out). */
  days: DayEntry[];
  totalMs: number;
  nightMs: number;
  napMs: number;
  naps: number;
  /** Averages over complete days that have sleep logged (a day with nothing logged is missing data, not zero sleep). */
  averagedDays: number;
  /** true when the averages lean on today, which isn't over yet. */
  includesToday: boolean;
  avgPerDayMs: number | null;
  avgNightMs: number | null;
  avgNapMs: number | null;
  napsPerDay: number | null;
  /** Sleeps that started in the period. */
  sessions: number;
  avgSessionMs: number | null;
  longest: { id: string; ms: number } | null;
}

export function summarizePeriod(events: BabyEvent[], start: number, end: number, now: number): PeriodSummary {
  const today = startOfDay(now);
  const days = daysBetween(start, end)
    .filter((d) => d <= today)
    .map((day) => ({ day, stats: dayStats(events, day, now) }));
  const sum = (f: (s: DayStats) => number) => days.reduce((a, d) => a + f(d.stats), 0);

  // Complete days with entries; today only counts if it is the only day there is.
  let avgDays = days.filter((d) => d.day < today && d.stats.sleepMs > 0);
  const includesToday = avgDays.length === 0 && days.some((d) => d.day === today && d.stats.sleepMs > 0);
  if (includesToday) avgDays = days.filter((d) => d.day === today);
  const avg = (f: (s: DayStats) => number) => (avgDays.length ? avgDays.reduce((a, d) => a + f(d.stats), 0) / avgDays.length : null);

  const started = activeEvents(events)
    .filter(isSleep)
    .filter((e) => {
      const t = ms(e.startAt);
      return t >= start && t < end && t <= now;
    });
  const lengths = started.map((e) => ({ id: e.id, ms: endOf(e, now) - ms(e.startAt) }));
  const finished = started.filter((e) => e.endAt !== null).map((e) => ms(e.endAt!) - ms(e.startAt));
  const longest = lengths.reduce<{ id: string; ms: number } | null>((b, x) => (!b || x.ms > b.ms ? x : b), null);

  return {
    days,
    totalMs: sum((s) => s.sleepMs),
    nightMs: sum((s) => s.nightMs),
    napMs: sum((s) => s.napMs),
    naps: sum((s) => s.naps),
    averagedDays: avgDays.length,
    includesToday,
    avgPerDayMs: avg((s) => s.sleepMs),
    avgNightMs: avg((s) => s.nightMs),
    avgNapMs: avg((s) => s.napMs),
    napsPerDay: avg((s) => s.naps),
    sessions: started.length,
    avgSessionMs: finished.length ? finished.reduce((a, b) => a + b, 0) / finished.length : null,
    longest,
  };
}

export interface TimelineSegment {
  id: string;
  kind: SleepKind;
  /** Clipped to the day. */
  from: number;
  to: number;
  /** Position inside the day, 0–1. */
  startFrac: number;
  endFrac: number;
  running: boolean;
}

/** Sleep blocks on one local day for a 24-hour strip (23 or 25 hours on DST days). */
export function dayTimeline(events: BabyEvent[], dayStart: number, now: number): TimelineSegment[] {
  const dayEnd = addDays(dayStart, 1);
  const len = dayEnd - dayStart;
  return sleepsOverlapping(events, dayStart, dayEnd, now)
    .map((e) => {
      const from = Math.max(ms(e.startAt), dayStart);
      const to = Math.min(endOf(e, now), dayEnd);
      return {
        id: e.id,
        kind: e.detail.kind,
        from,
        to,
        startFrac: (from - dayStart) / len,
        endFrac: (to - dayStart) / len,
        running: e.endAt === null,
      };
    })
    .filter((s) => s.to > s.from)
    .sort((a, b) => a.from - b.from);
}

/** Total minutes of a set of sleeps inside a window (each minute counted once per sleep). */
export const sleepMsIn = (sleeps: SleepEvent[], from: number, to: number, now: number) =>
  sleeps.reduce((a, e) => a + overlapMs(ms(e.startAt), endOf(e, now), from, to), 0);
