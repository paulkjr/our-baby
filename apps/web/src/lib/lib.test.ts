import { describe, expect, it } from "vitest";
import type { BabyEvent, SleepEvent } from "./types";
import {
  addEvent,
  newBottle,
  newSleep,
  runningOf,
  softDelete,
  restore,
  startBreast,
  startSleep,
  stopTimer,
  switchSide,
  breastDurations,
  nextBreastSide,
  type Meta,
} from "./events";
import { dayStats } from "./stats";
import { nextFeedEstimate } from "./predictions";
import { createDemoState } from "./demo-data";
import { addDays, formatAge, formatAgo, formatClock, formatDuration, HOUR, MIN, ms, startOfDay } from "./time";

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
let n = 0;
const meta = (now: number): Meta => ({ id: `t-${++n}`, babyId: "b", by: "p", now });

describe("time formatting", () => {
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("<1m");
    expect(formatDuration(45 * MIN)).toBe("45m");
    expect(formatDuration(2 * HOUR)).toBe("2h");
    expect(formatDuration(72 * MIN)).toBe("1h 12m");
  });
  it("formats a stopwatch", () => {
    expect(formatClock(4 * MIN + 7000)).toBe("4:07");
    expect(formatClock(HOUR + 4 * MIN + 7000)).toBe("1:04:07");
    expect(formatClock(-5)).toBe("0:00");
  });
  it("formats relative time", () => {
    expect(formatAgo(20_000)).toBe("just now");
    expect(formatAgo(90 * MIN)).toBe("1h 30m ago");
  });
  it("formats age in months and weeks", () => {
    expect(formatAge(at(2026, 1, 10), at(2026, 5, 24, 12))).toBe("4 months, 2 weeks");
    expect(formatAge(at(2026, 1, 10), at(2026, 1, 22))).toBe("1 week, 5 days");
  });
});

describe("day statistics", () => {
  it("splits a sleep that crosses midnight between the two days", () => {
    const s = newSleep(meta(0), at(2026, 3, 1, 22), at(2026, 3, 2, 6), "night");
    const day1 = dayStats([s], startOfDay(at(2026, 3, 1, 12)), at(2026, 3, 3));
    const day2 = dayStats([s], startOfDay(at(2026, 3, 2, 12)), at(2026, 3, 3));
    expect(day1.sleepMs).toBe(2 * HOUR);
    expect(day2.sleepMs).toBe(6 * HOUR);
    expect(day1.nightMs + day2.nightMs).toBe(8 * HOUR);
  });
  it("only counts a running sleep up to now", () => {
    const now = at(2026, 3, 1, 14);
    const s = newSleep(meta(now), at(2026, 3, 1, 13), null, "nap");
    expect(dayStats([s], startOfDay(now), now).napMs).toBe(HOUR);
  });
  it("ignores soft-deleted events and counts them again once restored", () => {
    const now = at(2026, 3, 1, 14);
    const b = newBottle(meta(now), at(2026, 3, 1, 9), 150, "formula");
    let events: BabyEvent[] = [b];
    events = softDelete(events, b.id, "p", now);
    expect(dayStats(events, startOfDay(now), now).bottleMl).toBe(0);
    events = restore(events, b.id, "p", now);
    expect(dayStats(events, startOfDay(now), now).bottleMl).toBe(150);
  });
});

describe("estimates", () => {
  it("never reports a negative countdown when a feed is overdue", () => {
    const now = at(2026, 3, 1, 18);
    const feeds = [
      newBottle(meta(now), at(2026, 3, 1, 9), 150, "formula"),
      newBottle(meta(now), at(2026, 3, 1, 12), 150, "formula"),
    ];
    const est = nextFeedEstimate(feeds, now)!;
    expect(est.overdue).toBe(true);
    expect(est.dueInMs).toBe(0);
    expect(est.at).toBe(at(2026, 3, 1, 15));
  });
});

describe("timers", () => {
  it("allows only one running sleep", () => {
    const now = at(2026, 3, 1, 13);
    let events: BabyEvent[] = [];
    events = startSleep(events, meta(now), "nap");
    events = startSleep(events, meta(now + MIN), "nap");
    expect(events.filter((e) => e.type === "sleep" && e.endAt === null)).toHaveLength(1);
  });
  it("switches breast sides into closed segments and stops cleanly", () => {
    const t0 = at(2026, 3, 1, 10);
    let events = startBreast([], meta(t0), "L");
    const id = events[0].id;
    events = switchSide(events, id, "p", t0 + 8 * MIN);
    const running = runningOf(events, "breastfeed")!;
    expect(running.detail.segments.map((s) => s.side)).toEqual(["L", "R"]);
    expect(running.detail.segments[0].endAt).not.toBeNull();
    events = stopTimer(events, id, "p", t0 + 14 * MIN);
    const done = events[0];
    expect(done.endAt).not.toBeNull();
    if (done.type !== "breastfeed") throw new Error("wrong type");
    expect(breastDurations(done, t0 + 60 * MIN)).toEqual({ L: 8 * MIN, R: 6 * MIN });
    expect(nextBreastSide(events)).toBe("L");
    expect(done.version).toBe(3);
  });
  it("never stops a timer before it started", () => {
    const t0 = at(2026, 3, 1, 10);
    const s = newSleep(meta(t0), t0, null, "nap");
    const [stopped] = stopTimer(addEvent([], s), s.id, "p", t0 - 5 * MIN);
    expect(ms(stopped.endAt!)).toBe(t0);
  });
});

describe("demo data", () => {
  const now = at(2026, 12, 7, 15, 20);
  const a = createDemoState(now);

  it("is deterministic for the same moment", () => {
    expect(createDemoState(now)).toEqual(a);
  });
  it("has eight days of events and nothing in the future", () => {
    expect(a.events.length).toBeGreaterThan(100);
    expect(a.events.every((e) => ms(e.startAt) <= now)).toBe(true);
    expect(a.events.every((e) => e.endAt === null || ms(e.endAt) <= now)).toBe(true);
    const first = Math.min(...a.events.map((e) => ms(e.startAt)));
    expect(first).toBeGreaterThanOrEqual(addDays(startOfDay(now), -7));
  });
  it("has no overlapping sleeps and at most one running timer", () => {
    const sleeps = a.events
      .filter((e): e is SleepEvent => e.type === "sleep")
      .sort((x, y) => ms(x.startAt) - ms(y.startAt));
    for (let i = 1; i < sleeps.length; i++) {
      expect(ms(sleeps[i].startAt)).toBeGreaterThanOrEqual(ms(sleeps[i - 1].endAt ?? new Date(now).toISOString()));
    }
    expect(sleeps.filter((s) => s.endAt === null).length).toBeLessThanOrEqual(1);
    expect(a.events.some((e) => e.type === "breastfeed" && e.endAt === null)).toBe(false);
  });
  it("uses a computed birth date about 19 weeks back", () => {
    const weeks = (now - ms(a.baby.birthAt)) / (7 * 24 * HOUR);
    expect(weeks).toBeGreaterThan(19);
    expect(weeks).toBeLessThan(20);
  });
});
