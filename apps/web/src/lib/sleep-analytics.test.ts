import { describe, expect, it } from "vitest";
import { newSleep, softDelete } from "./events";
import { dayTimeline, sleepsOverlapping, summarizePeriod } from "./sleep-analytics";
import { dayStats } from "./stats";
import { addDays, addMonths, dayKey, HOUR, MIN, parseDayKey, startOfMonth, startOfWeek } from "./time";
import type { BabyEvent } from "./types";

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
let n = 0;
const sleep = (start: number, end: number | null, kind: "nap" | "night" = "nap") =>
  newSleep({ id: `s${++n}`, babyId: "b", by: "p", now: start }, start, end, kind);

describe("date keys and periods", () => {
  it("round-trips day keys and rejects bad ones", () => {
    const d = at(2026, 12, 7);
    expect(dayKey(d)).toBe("2026-12-07");
    expect(parseDayKey("2026-12-07")).toBe(d);
    expect(parseDayKey("2026-02-30")).toBeNull();
    expect(parseDayKey("x")).toBeNull();
    expect(parseDayKey(null)).toBeNull();
  });
  it("weeks start on Monday, months on the 1st", () => {
    expect(startOfWeek(at(2026, 12, 7, 15))).toBe(at(2026, 12, 7)); // Monday
    expect(startOfWeek(at(2026, 12, 13, 23))).toBe(at(2026, 12, 7)); // Sunday
    expect(startOfMonth(at(2026, 12, 7, 15))).toBe(at(2026, 12, 1));
    expect(addMonths(at(2026, 12, 1), 1)).toBe(at(2027, 1, 1));
  });
});

describe("longest sleep", () => {
  it("remembers which session was the longest", () => {
    const day = at(2026, 12, 7);
    const a = sleep(at(2026, 12, 7, 9), at(2026, 12, 7, 10));
    const b = sleep(at(2026, 12, 7, 13), at(2026, 12, 7, 15, 30));
    const s = dayStats([a, b], day, at(2026, 12, 7, 20));
    expect(s.longestSleepId).toBe(b.id);
    expect(s.longestSleepMs).toBe(2.5 * HOUR);
  });
});

describe("period summary", () => {
  const now = at(2026, 12, 10, 12); // Thursday noon
  const events: BabyEvent[] = [
    sleep(at(2026, 12, 7, 20), at(2026, 12, 8, 6), "night"), // Mon night 10h
    sleep(at(2026, 12, 8, 10), at(2026, 12, 8, 11), "nap"), // Tue nap 1h
    sleep(at(2026, 12, 8, 20), at(2026, 12, 9, 6), "night"), // Tue night 10h
    sleep(at(2026, 12, 10, 9), at(2026, 12, 10, 10), "nap"), // Thu nap 1h (today)
  ];
  const week = summarizePeriod(events, at(2026, 12, 7), addDays(at(2026, 12, 7), 7), now);

  it("leaves out future days", () => {
    expect(week.days).toHaveLength(4); // Mon–Thu
  });
  it("totals clip sleep at midnight", () => {
    expect(week.totalMs).toBe(22 * HOUR);
    expect(week.nightMs).toBe(20 * HOUR);
    expect(week.naps).toBe(2);
  });
  it("averages over complete days with entries, not over empty or partial days", () => {
    // Mon 4h (20–24), Tue 6+1+4 = 11h, Wed 6h; Thu (today) excluded.
    expect(week.averagedDays).toBe(3);
    expect(week.avgPerDayMs).toBe((4 + 11 + 6) * HOUR / 3);
  });
  it("finds the longest session that started in the period", () => {
    expect(week.longest?.ms).toBe(10 * HOUR);
    expect(week.sessions).toBe(4);
    expect(week.avgSessionMs).toBe((10 + 1 + 10 + 1) * HOUR / 4);
  });
  it("an empty period has no averages (not zero)", () => {
    const empty = summarizePeriod([], at(2026, 12, 7), at(2026, 12, 14), now);
    expect(empty.avgPerDayMs).toBeNull();
    expect(empty.longest).toBeNull();
  });
  it("deleted sleeps are left out", () => {
    const del = softDelete(events, events[0].id, "p", now);
    expect(summarizePeriod(del, at(2026, 12, 7), at(2026, 12, 14), now).totalMs).toBe(12 * HOUR);
  });
});

describe("timeline", () => {
  it("clips blocks to the day and positions them", () => {
    const night = sleep(at(2026, 12, 7, 20), at(2026, 12, 8, 6), "night");
    const segs = dayTimeline([night], at(2026, 12, 8), at(2026, 12, 8, 12));
    expect(segs).toHaveLength(1);
    expect(segs[0].startFrac).toBe(0);
    expect(segs[0].endFrac).toBeCloseTo(6 / 24);
  });
  it("a running sleep ends at now", () => {
    const running = sleep(at(2026, 12, 8, 10), null);
    const segs = dayTimeline([running], at(2026, 12, 8), at(2026, 12, 8, 11, 30));
    expect(segs[0].running).toBe(true);
    expect(segs[0].to - segs[0].from).toBe(90 * MIN);
  });
  it("lists sleeps overlapping a range, newest first", () => {
    const a = sleep(at(2026, 12, 8, 9), at(2026, 12, 8, 10));
    const b = sleep(at(2026, 12, 8, 13), at(2026, 12, 8, 14));
    expect(sleepsOverlapping([a, b], at(2026, 12, 8), at(2026, 12, 9), at(2026, 12, 8, 20)).map((e) => e.id)).toEqual([b.id, a.id]);
  });
});
