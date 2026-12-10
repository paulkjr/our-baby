// Simple, explainable estimates (plan §8 "Smart predictions" v1).
// Always presented to the user as estimates, never as advice.

import type { BabyEvent, SleepEvent } from "./types";
import { activeEvents, runningOf } from "./events";
import { avgFeedIntervalMs, isFeed, lastWhere } from "./stats";
import { ageInWeeks, HOUR, MIN, ms } from "./time";

/** Typical awake-time ranges by age (minutes). General reference ranges, not medical guidance. */
const WAKE_WINDOWS: { maxWeeks: number; min: number; max: number }[] = [
  { maxWeeks: 6, min: 45, max: 60 },
  { maxWeeks: 12, min: 60, max: 90 },
  { maxWeeks: 16, min: 75, max: 120 },
  { maxWeeks: 26, min: 105, max: 150 },
  { maxWeeks: 40, min: 120, max: 180 },
  { maxWeeks: Infinity, min: 150, max: 240 },
];

export function ageWakeWindow(weeks: number): { min: number; max: number } {
  const row = WAKE_WINDOWS.find((r) => weeks < r.maxWeeks) ?? WAKE_WINDOWS[WAKE_WINDOWS.length - 1];
  return { min: row.min, max: row.max };
}

export interface Estimate {
  /** Centre of the estimate. */
  at: number;
  windowStart: number;
  windowEnd: number;
  /** ms until `at`; never negative (0 = due now). */
  dueInMs: number;
  overdue: boolean;
  basis: string;
}

const DEFAULT_FEED_INTERVAL = 3 * HOUR;

export function nextFeedEstimate(events: BabyEvent[], now: number): Estimate | null {
  const last = lastWhere(events, now, isFeed);
  if (!last) return null;
  const avg = avgFeedIntervalMs(events, now);
  const interval = avg ?? DEFAULT_FEED_INTERVAL;
  const at = ms(last.startAt) + interval;
  return {
    at,
    windowStart: at - 15 * MIN,
    windowEnd: at + 15 * MIN,
    dueInMs: Math.max(0, at - now),
    overdue: at <= now,
    basis: avg ? "average gap between feeds in the last 24 hours" : "a typical 3-hour gap (not enough recent feeds yet)",
  };
}

/** Daytime awake stretches between consecutive sleeps over the last `days` days (minutes). */
export function recentWakeWindows(events: BabyEvent[], now: number, days = 3): number[] {
  const sleeps = activeEvents(events)
    .filter((e): e is SleepEvent => e.type === "sleep" && e.endAt !== null)
    .filter((e) => ms(e.startAt) >= now - days * 24 * HOUR && ms(e.startAt) <= now)
    .sort((a, b) => ms(a.startAt) - ms(b.startAt));
  const out: number[] = [];
  for (let i = 1; i < sleeps.length; i++) {
    const prevEnd = ms(sleeps[i - 1].endAt!);
    const nextStart = ms(sleeps[i].startAt);
    const gap = nextStart - prevEnd;
    const hour = new Date(prevEnd).getHours();
    // Only daytime wake windows ending in a sleep; skip short night wakings.
    if (gap > 20 * MIN && gap < 6 * HOUR && hour >= 6 && hour < 19) out.push(gap / MIN);
  }
  return out;
}

export function nextSleepEstimate(events: BabyEvent[], now: number, birthAt: number): Estimate | null {
  if (runningOf(events, "sleep")) return null;
  const last = lastWhere(events, now, (e) => e.type === "sleep" && e.endAt !== null);
  if (!last || last.endAt === null) return null;
  const range = ageWakeWindow(ageInWeeks(birthAt, now));
  const own = recentWakeWindows(events, now);
  const mean = own.length ? own.reduce((a, b) => a + b, 0) / own.length : (range.min + range.max) / 2;
  const minutes = Math.min(range.max, Math.max(range.min, mean));
  const at = ms(last.endAt) + minutes * MIN;
  return {
    at,
    windowStart: at - 10 * MIN,
    windowEnd: at + 15 * MIN,
    dueInMs: Math.max(0, at - now),
    overdue: at <= now,
    basis: own.length
      ? `average awake time over the last 3 days, kept within the typical ${range.min}–${range.max} min range for this age`
      : `the typical ${range.min}–${range.max} min awake time for this age`,
  };
}
