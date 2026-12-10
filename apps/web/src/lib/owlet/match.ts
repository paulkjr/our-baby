// Layer separation: recorded sleep (the log) is the only thing that is counted.
// Owlet-detected periods are matched against it: a period that overlaps a recorded
// session is "seen by Owlet" on that session; one with no recorded session becomes
// a suggestion the parents can add. Nothing is merged or counted twice.

import { activeEvents, endOf } from "@/lib/events";
import { ms, overlapMs } from "@/lib/time";
import type { BabyEvent, SleepEvent } from "@/lib/types";
import type { OwletSleepPeriod } from "./types";

export interface MatchedPeriod {
  period: OwletSleepPeriod;
  /** The recorded session it belongs to, or null if nothing was logged. */
  sessionId: string | null;
}

/** A period counts as already logged if it overlaps a session by 10 min or half its length. */
const MATCH_MIN_MS = 10 * 60_000;

export function matchPeriods(periods: OwletSleepPeriod[], events: BabyEvent[], now: number): MatchedPeriod[] {
  const sleeps = activeEvents(events).filter((e): e is SleepEvent => e.type === "sleep");
  return periods.map((period) => {
    const ps = ms(period.start);
    const pe = ms(period.end);
    let best: { id: string; overlap: number } | null = null;
    for (const e of sleeps) {
      const o = overlapMs(ps, pe, ms(e.startAt), endOf(e, now));
      if (o > 0 && (!best || o > best.overlap)) best = { id: e.id, overlap: o };
    }
    const enough = best && best.overlap >= Math.min(MATCH_MIN_MS, (pe - ps) / 2);
    return { period, sessionId: enough ? best!.id : null };
  });
}

/** Periods with no recorded session: offered as "Add to log", never counted until added. */
export const unloggedPeriods = (periods: OwletSleepPeriod[], events: BabyEvent[], now: number) =>
  matchPeriods(periods, events, now)
    .filter((m) => m.sessionId === null && !m.period.ongoing)
    .map((m) => m.period);
