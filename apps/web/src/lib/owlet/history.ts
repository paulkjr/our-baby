// Home Assistant history (recorded state changes) -> summaries Our Baby can show.
// HA stores a value only when it changes, so each value holds until the next one;
// "unavailable"/"unknown" mark gaps (sock off, connection lost). Pure functions.

import type { OwletSleepPeriod, SeriesPoint, VitalStats } from "./types";
import { isDead, toNumber } from "./normalize";

export interface StatePoint {
  t: number;
  v: string;
}

/**
 * Parses REST /api/history/period output (minimal_response): one array per entity,
 * the first row carrying entity_id. Unknown shapes are ignored, never guessed.
 */
export function parseHistory(raw: unknown): Map<string, StatePoint[]> {
  const out = new Map<string, StatePoint[]>();
  if (!Array.isArray(raw)) return out;
  for (const rows of raw) {
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const id = (rows[0] as { entity_id?: unknown })?.entity_id;
    if (typeof id !== "string") continue;
    const points: StatePoint[] = [];
    for (const r of rows as { state?: unknown; last_changed?: unknown; last_updated?: unknown }[]) {
      const ts = typeof r.last_changed === "string" ? r.last_changed : typeof r.last_updated === "string" ? r.last_updated : null;
      const t = ts ? Date.parse(ts) : NaN;
      if (!Number.isFinite(t) || typeof r.state !== "string") continue;
      points.push({ t, v: r.state });
    }
    points.sort((a, b) => a.t - b.t);
    out.set(id, points);
  }
  return out;
}

interface Span {
  start: number;
  end: number;
  v: string;
}

/** Each value as a span inside [from, to): it lasts until the next recorded change. */
export function spans(points: StatePoint[], from: number, to: number): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < points.length; i++) {
    const start = Math.max(points[i].t, from);
    const end = Math.min(i + 1 < points.length ? points[i + 1].t : to, to);
    if (end > start) out.push({ start, end, v: points[i].v });
  }
  return out;
}

/** Time-weighted average, min and max of the numeric values in the range. */
export function summarize(points: StatePoint[], from: number, to: number): { stats: VitalStats | null; coveredMs: number } {
  let covered = 0;
  let weighted = 0;
  let min = Infinity;
  let max = -Infinity;
  let samples = 0;
  for (const s of spans(points, from, to)) {
    const n = toNumber(s.v);
    if (n === null) continue;
    const dur = s.end - s.start;
    covered += dur;
    weighted += n * dur;
    min = Math.min(min, n);
    max = Math.max(max, n);
    samples++;
  }
  if (samples === 0 || covered === 0) return { stats: null, coveredMs: 0 };
  return { stats: { avg: weighted / covered, min, max, samples }, coveredMs: covered };
}

/** Union length of the numeric spans of several series (no double counting of overlaps). */
export function coveredUnion(series: StatePoint[][], from: number, to: number): number {
  const ranges = series
    .flatMap((pts) => spans(pts, from, to).filter((s) => toNumber(s.v) !== null))
    .map((s) => [s.start, s.end] as const)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let curS = -Infinity;
  let curE = -Infinity;
  for (const [s, e] of ranges) {
    if (s > curE) {
      if (curE > curS) total += curE - curS;
      curS = s;
      curE = e;
    } else curE = Math.max(curE, e);
  }
  if (curE > curS) total += curE - curS;
  return total;
}

/** Sample-and-hold series for a small chart: the recorded value at each step, null in gaps. */
export function downsample(points: StatePoint[], from: number, to: number, steps = 96): SeriesPoint[] {
  if (to <= from || steps < 2) return [];
  const out: SeriesPoint[] = [];
  const step = (to - from) / (steps - 1);
  let i = -1;
  for (let k = 0; k < steps; k++) {
    const t = from + k * step;
    while (i + 1 < points.length && points[i + 1].t <= t) i++;
    out.push({ t, v: i >= 0 ? toNumber(points[i].v) : null });
  }
  return out;
}

// ---------- sleep state ----------

/** Short awake / no-data gaps inside a sleep are bridged (a stir, a connection blip). */
export const AWAKE_BRIDGE_MS = 15 * 60_000;
export const NO_DATA_BRIDGE_MS = 5 * 60_000;
/** Shorter detected periods are ignored. */
export const MIN_PERIOD_MS = 10 * 60_000;

type SleepClass = "asleep" | "awake" | "none";

/** Values seen so far: awake / light_sleep / deep_sleep / asleep. Anything else is "no data". */
export function classifySleepState(v: string): SleepClass {
  if (isDead(v)) return "none";
  const s = v.toLowerCase();
  if (s.includes("awake") || s === "wake") return "awake";
  if (s.includes("sleep")) return "asleep";
  return "none";
}

/** Periods the sock reported as asleep, oldest first. */
export function detectSleep(points: StatePoint[], from: number, to: number): OwletSleepPeriod[] {
  const segs = spans(points, from, to).map((s) => ({ ...s, c: classifySleepState(s.v) }));
  const periods: OwletSleepPeriod[] = [];
  let i = 0;
  while (i < segs.length) {
    if (segs[i].c !== "asleep") {
      i++;
      continue;
    }
    const start = segs[i].start;
    let end = segs[i].end;
    let awakeMs = 0;
    let j = i + 1;
    while (j < segs.length) {
      const g = segs[j];
      if (g.c === "asleep") {
        end = g.end;
        j++;
        continue;
      }
      // A gap is bridged only if it is short and sleep resumes right after it.
      const limit = g.c === "awake" ? AWAKE_BRIDGE_MS : NO_DATA_BRIDGE_MS;
      const next = segs[j + 1];
      if (g.end - g.start <= limit && next && next.c === "asleep") {
        if (g.c === "awake") awakeMs += g.end - g.start;
        j++;
        continue;
      }
      break;
    }
    if (end - start >= MIN_PERIOD_MS) {
      const last = segs[j - 1];
      periods.push({
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        awakeMs,
        ongoing: last.c === "asleep" && last.end >= to && j === segs.length,
      });
    }
    i = j;
  }
  return periods;
}
