// Aggregations. Day boundaries are local midnight; sleep that crosses midnight
// is clipped so each day only counts the minutes that fell inside it.

import type { BabyEvent, BreastfeedEvent } from "./types";
import { activeEvents, breastDurations, endOf } from "./events";
import { addDays, HOUR, MIN, ms, overlapMs } from "./time";

/**
 * Screens tick once a minute with `now` floored to the minute, so anything
 * started within the current minute still counts as "not in the future".
 */
export const FUTURE_TOLERANCE = MIN;

export interface DayStats {
  feeds: number;
  bottles: number;
  bottleMl: number;
  breastfeeds: number;
  breastMs: number;
  sleepMs: number;
  napMs: number;
  nightMs: number;
  naps: number;
  longestSleepMs: number;
  /** The sleep behind longestSleepMs (full length, even across midnight). */
  longestSleepId: string | null;
  diapers: number;
  wet: number;
  dirty: number;
  wetOnly: number;
  dirtyOrBoth: number;
}

export function emptyStats(): DayStats {
  return {
    feeds: 0,
    bottles: 0,
    bottleMl: 0,
    breastfeeds: 0,
    breastMs: 0,
    sleepMs: 0,
    napMs: 0,
    nightMs: 0,
    naps: 0,
    longestSleepMs: 0,
    longestSleepId: null,
    diapers: 0,
    wet: 0,
    dirty: 0,
    wetOnly: 0,
    dirtyOrBoth: 0,
  };
}

export function dayStats(events: BabyEvent[], dayStart: number, now: number): DayStats {
  const dayEnd = addDays(dayStart, 1);
  const cutoff = Math.min(dayEnd, now);
  const s = emptyStats();
  for (const e of activeEvents(events)) {
    const start = ms(e.startAt);
    const startsToday = start >= dayStart && start < dayEnd;
    switch (e.type) {
      case "bottle":
        if (startsToday) {
          s.feeds++;
          s.bottles++;
          s.bottleMl += e.detail.amountMl;
        }
        break;
      case "breastfeed":
        if (startsToday) {
          const d = breastDurations(e, now);
          s.feeds++;
          s.breastfeeds++;
          s.breastMs += d.L + d.R;
        }
        break;
      case "sleep": {
        const end = endOf(e, now);
        const inside = overlapMs(start, end, dayStart, cutoff);
        if (inside > 0) {
          s.sleepMs += inside;
          if (e.detail.kind === "nap") s.napMs += inside;
          else s.nightMs += inside;
          if (end - start > s.longestSleepMs) {
            s.longestSleepMs = end - start;
            s.longestSleepId = e.id;
          }
        }
        if (startsToday && e.detail.kind === "nap") s.naps++;
        break;
      }
      case "diaper":
        if (startsToday) {
          s.diapers++;
          const k = e.detail.kind;
          if (k === "wet" || k === "both") s.wet++;
          if (k === "dirty" || k === "both") s.dirty++;
          if (k === "wet") s.wetOnly++;
          else s.dirtyOrBoth++;
        }
        break;
    }
  }
  return s;
}

/** Day starts for the last n days, oldest first, ending with todayStart. */
export function lastNDays(n: number, todayStart: number): number[] {
  return Array.from({ length: n }, (_, i) => addDays(todayStart, i - (n - 1)));
}

/** Newest first by start time; same-minute entries fall back to creation order. */
export function byNewest(a: BabyEvent, b: BabyEvent): number {
  return ms(b.startAt) - ms(a.startAt) || ms(b.createdAt) - ms(a.createdAt);
}

/** Events that start inside the given local day, newest first. */
export function eventsOnDay(events: BabyEvent[], dayStart: number): BabyEvent[] {
  const dayEnd = addDays(dayStart, 1);
  return activeEvents(events)
    .filter((e) => {
      const t = ms(e.startAt);
      return t >= dayStart && t < dayEnd;
    })
    .sort(byNewest);
}

export const isFeed = (e: BabyEvent) => e.type === "bottle" || e.type === "breastfeed";

/** Most recent active event matching pred, by start time (ignores future-dated items). */
export function lastWhere(events: BabyEvent[], now: number, pred: (e: BabyEvent) => boolean): BabyEvent | null {
  let best: BabyEvent | null = null;
  for (const e of activeEvents(events)) {
    if (!pred(e)) continue;
    const t = ms(e.startAt);
    if (t >= now + FUTURE_TOLERANCE) continue;
    if (!best || byNewest(e, best) < 0) best = e;
  }
  return best;
}

/** Average gap between consecutive feed starts inside the window ending now. */
export function avgFeedIntervalMs(events: BabyEvent[], now: number, windowMs = 24 * HOUR): number | null {
  const starts = activeEvents(events)
    .filter(isFeed)
    .map((e) => ms(e.startAt))
    .filter((t) => t < now + FUTURE_TOLERANCE && t >= now - windowMs)
    .sort((a, b) => a - b);
  if (starts.length < 2) return null;
  return (starts[starts.length - 1] - starts[0]) / (starts.length - 1);
}

export function totalBreastMs(e: BreastfeedEvent, now: number): number {
  const d = breastDurations(e, now);
  return d.L + d.R;
}
