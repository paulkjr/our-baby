import { describe, expect, it } from "vitest";
import {
  agendaDays,
  calendarEntries,
  dayDots,
  daysWithEntries,
  entriesOnDay,
  layoutColumns,
  monthGrid,
  periodDays,
  periodStrip,
  selectionFor,
  stepPeriod,
  stripLabel,
  viewRange,
} from "./calendar";
import { newBottle, newDiaper, newSleep, softDelete } from "./events";
import { addDays, HOUR, MIN, startOfDay } from "./time";
import type { CalendarItem } from "./types";

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
let n = 0;
const meta = (t: number) => ({ id: `e${++n}`, babyId: "b", by: "p", now: t });
const item = (p: Partial<CalendarItem> & { startAt: string }): CalendarItem => ({
  id: `i${++n}`,
  babyId: "b",
  kind: "appointment",
  title: "Check-up",
  endAt: null,
  allDay: false,
  location: "",
  note: "",
  createdBy: "p",
  updatedBy: "p",
  createdAt: p.startAt,
  updatedAt: p.startAt,
  version: 1,
  deletedAt: null,
  ...p,
});
const iso = (t: number) => new Date(t).toISOString();
const NOW = at(2026, 12, 7, 21);

describe("month grid and periods", () => {
  it("has 42 days from Monday, one per calendar day, across the DST change", () => {
    const g = monthGrid(at(2026, 11, 15));
    expect(g).toHaveLength(42);
    expect(new Date(g[0]).getDay()).toBe(1);
    expect(g[0]).toBe(at(2026, 10, 26));
    for (let i = 1; i < 42; i++) {
      expect(g[i]).toBe(startOfDay(g[i]));
      const gap = g[i] - g[i - 1];
      expect(gap).toBeGreaterThanOrEqual(23 * HOUR);
      expect(gap).toBeLessThanOrEqual(25 * HOUR);
    }
    expect(g[41]).toBe(at(2026, 12, 6));
  });

  it("steps periods and reads ranges", () => {
    expect(stepPeriod("week", at(2026, 12, 9), -1)).toBe(at(2026, 11, 30));
    expect(stepPeriod("month", at(2026, 12, 9), 1)).toBe(at(2027, 1, 1));
    expect(stepPeriod("year", at(2026, 12, 9), 1)).toBe(at(2027, 1, 1));
    expect(stepPeriod("day", at(2026, 11, 1, 12), 1)).toBe(at(2026, 11, 2));
    expect(viewRange("week", at(2026, 12, 9))).toEqual({ from: at(2026, 12, 7), to: at(2026, 12, 14) });
    expect(viewRange("month", at(2026, 12, 9)).from).toBe(at(2026, 11, 30));
  });

  it("selects today inside the current period, else its first day", () => {
    const today = at(2026, 12, 7);
    expect(selectionFor("month", at(2026, 12, 1), today)).toBe(today);
    expect(selectionFor("month", at(2026, 11, 1), today)).toBe(at(2026, 11, 1));
    expect(selectionFor("week", at(2026, 11, 30), today)).toBe(at(2026, 11, 30));
  });

  it("labels the strip like the Okie calendar", () => {
    expect(stripLabel("day", at(2026, 12, 7), true, "en-US")).toEqual({ label: "MON 7", sub: "DEC" });
    expect(stripLabel("week", at(2026, 12, 7), true, "en-US").label).toBe("DEC 7–13");
    expect(stripLabel("week", at(2026, 11, 30), true, "en-US").label).toBe("NOV 30 – DEC 6");
    expect(stripLabel("month", at(2027, 1, 1), false, "en-US").label).toBe("JANUARY 2027");
    expect(stripLabel("month", at(2027, 1, 1), true, "en-US")).toEqual({ label: "JANUARY", sub: "2027" });
    const strip = periodStrip("month", at(2026, 12, 1), at(2026, 11, 5), NOW, 2, 2, "en-US");
    expect(strip.map((s) => s.label)).toEqual(["OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY 2027", "FEBRUARY"]);
    expect(strip.find((s) => s.active)?.label).toBe("NOVEMBER");
    expect(strip.find((s) => s.today)?.label).toBe("DECEMBER");
  });
});

describe("entries", () => {
  const night = newSleep(meta(at(2026, 12, 6, 19)), at(2026, 12, 6, 19, 30), at(2026, 12, 7, 6), "night");
  const bottle = newBottle(meta(at(2026, 12, 7, 8)), at(2026, 12, 7, 8), 120, "formula");
  const diaper = newDiaper(meta(at(2026, 12, 7, 8, 10)), at(2026, 12, 7, 8, 10), "wet");
  const dirty = newDiaper(meta(at(2026, 12, 7, 9)), at(2026, 12, 7, 9), "dirty");
  const [gone] = softDelete([dirty], dirty.id, "p", NOW);
  const visit = item({ startAt: iso(at(2026, 12, 7, 10)), endAt: iso(at(2026, 12, 7, 11)) });
  const shots = item({ kind: "vaccination", title: "Shots", startAt: iso(at(2026, 12, 9)), endAt: iso(at(2026, 12, 11)), allDay: true });
  const removed = item({ startAt: iso(at(2026, 12, 7, 12)), deletedAt: iso(NOW) });
  const entries = calendarEntries([night, bottle, diaper, gone], [visit, shots, removed], NOW);

  it("skips deleted entries and keeps the layers apart", () => {
    expect(entries.map((e) => e.kind).sort()).toEqual(["diaper", "feed", "plan", "plan", "sleep"]);
  });

  it("shows a sleep across midnight on both days", () => {
    expect(entriesOnDay(entries, at(2026, 12, 6)).map((e) => e.kind)).toEqual(["sleep"]);
    expect(entriesOnDay(entries, at(2026, 12, 7)).map((e) => e.kind)).toEqual(["sleep", "feed", "diaper", "plan"]);
  });

  it("puts a multi-day all-day item on every day it covers, first in the list", () => {
    for (const d of [9, 10]) expect(entriesOnDay(entries, at(2026, 12, d)).map((e) => e.key)).toEqual([`i:${shots.id}`]);
    expect(entriesOnDay(entries, at(2026, 12, 11))).toHaveLength(0);
  });

  it("gives one dot per colour group, plans first, at most 3", () => {
    expect(dayDots(entriesOnDay(entries, at(2026, 12, 7)))).toEqual(["plan", "sleep", "feed"]);
  });

  it("lists the picked day even when empty, then the days that have entries", () => {
    const list = agendaDays(entries, at(2026, 12, 8));
    expect(list.map((d) => d.day)).toEqual([at(2026, 12, 8), at(2026, 12, 9), at(2026, 12, 10)]);
    expect(list[0].entries).toHaveLength(0);
    expect(periodDays(entries, at(2026, 12, 7), 7)).toHaveLength(7);
  });

  it("marks year days", () => {
    const set = daysWithEntries(entries, at(2026, 1, 1), at(2027, 1, 1), ["plan"]);
    expect([...set].sort()).toEqual([at(2026, 12, 7), at(2026, 12, 9), at(2026, 12, 10)]);
  });
});

describe("day grid columns", () => {
  it("puts overlapping entries side by side and leaves the rest full width", () => {
    const day = at(2026, 12, 7);
    const e = (key: string, s: number, end: number) => ({ key, kind: "feed" as const, start: s, end, allDay: false, source: null as never });
    const cols = layoutColumns(
      [e("a", day + 8 * HOUR, day + 8 * HOUR), e("b", day + 8 * HOUR + 5 * MIN, day + 8 * HOUR + 5 * MIN), e("c", day + 13 * HOUR, day + 14 * HOUR)],
      day,
    );
    expect(cols.get("a")).toEqual({ col: 0, cols: 2 });
    expect(cols.get("b")).toEqual({ col: 1, cols: 2 });
    expect(cols.get("c")).toEqual({ col: 0, cols: 1 });
  });
});

it("never lists entries after now", () => {
  const later = newBottle(meta(NOW + HOUR), NOW + HOUR, 90, "formula");
  expect(calendarEntries([later], [], NOW)).toHaveLength(0);
  expect(addDays(at(2026, 12, 7), 1)).toBe(at(2026, 12, 8));
});
