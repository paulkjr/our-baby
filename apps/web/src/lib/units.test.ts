import { describe, expect, it } from "vitest";
import { clampMl, eventDetail, newBottle } from "./events";
import {
  DEFAULT_PREFS,
  formatDisplay,
  formatTimeOfDay,
  G_PER_LB,
  makeUnits,
  ML_PER_FL_OZ,
  normalizePrefs,
  nudgeDisplay,
  snapDisplay,
  specFor,
  toCanonical,
  toDisplay,
} from "./units";

const metric = makeUnits(DEFAULT_PREFS, "en-US");
const imperial = makeUnits({ time: "24h", volume: "floz", weight: "lb", length: "in" }, "en-US");
const floz = specFor("floz");

describe("conversions keep precision", () => {
  it("4 fl oz round-trips exactly through canonical ml", () => {
    const ml = toCanonical(floz, 4);
    expect(ml).toBeCloseTo(118.29411825, 10);
    expect(clampMl(ml)).toBe(ml); // stored as-is, not rounded to 118
    expect(toDisplay(floz, clampMl(ml))).toBeCloseTo(4, 12);
    expect(imperial.volume(ml)).toBe("4\u00a0fl oz");
    expect(metric.volume(ml)).toBe("118\u00a0ml");
  });

  it("shows the same stored value in either unit without changing it", () => {
    const e = newBottle({ id: "b", babyId: "x", by: "p", now: 0 }, 0, 80, "formula");
    expect(eventDetail(e, 0, metric)).toBe("80\u00a0ml · Formula");
    expect(eventDetail(e, 0, imperial)).toBe("2.7\u00a0fl oz · Formula");
    expect(e.detail.amountMl).toBe(80);
  });

  it("clamps the bottle range without rounding", () => {
    expect(clampMl(-5)).toBe(0);
    expect(clampMl(9999)).toBe(500);
    expect(clampMl(Number.NaN)).toBe(0);
    expect(clampMl(87.5)).toBe(87.5);
  });
});

describe("weights and lengths", () => {
  it("formats grams as kg and as lb + oz with carry", () => {
    expect(metric.weight(3420)).toBe("3.42\u00a0kg");
    expect(imperial.weight(3420)).toBe("7\u00a0lb 9\u00a0oz");
    expect(imperial.weight(7.999 * G_PER_LB)).toBe("8\u00a0lb 0\u00a0oz");
    expect(imperial.weight(8 * G_PER_LB)).toBe("8\u00a0lb 0\u00a0oz");
  });

  it("formats centimetres and inches", () => {
    expect(metric.length(51)).toBe("51\u00a0cm");
    expect(metric.length(51.5)).toBe("51.5\u00a0cm");
    expect(imperial.length(51)).toBe("20.08\u00a0in");
    expect(imperial.length(20.5 * 2.54)).toBe("20.5\u00a0in");
  });
});

describe("picker grid", () => {
  it("snaps to the unit's increment and stays in range", () => {
    expect(snapDisplay(floz, 2.705)).toBe(2.5);
    expect(snapDisplay(floz, 2.76)).toBe(3);
    expect(snapDisplay(specFor("ml"), 83)).toBe(85);
    expect(snapDisplay(specFor("ml"), 0)).toBe(5);
    expect(snapDisplay(floz, 99)).toBe(16.5);
    expect(floz.max * ML_PER_FL_OZ).toBeLessThanOrEqual(500);
  });

  it("nudges onto the grid instead of keeping the offset", () => {
    expect(nudgeDisplay(floz, 2.705, 1)).toBe(3);
    expect(nudgeDisplay(floz, 2.705, -1)).toBe(2.5);
    expect(nudgeDisplay(floz, 3, 1)).toBe(3.5);
    expect(nudgeDisplay(specFor("ml"), 83, 1)).toBe(90);
    expect(nudgeDisplay(specFor("ml"), 90, -1)).toBe(80);
  });

  it("always changes the shown value (lb rounds to whole ounces)", () => {
    const lb = specFor("lb");
    const born = toDisplay(lb, 3420); // 7.54 lb, shown as 7 lb 9 oz
    expect(formatDisplay(lb, nudgeDisplay(lb, born, 1))).toBe("7\u00a0lb 10\u00a0oz");
    expect(formatDisplay(lb, nudgeDisplay(lb, born, -1))).toBe("7\u00a0lb 8\u00a0oz");
  });

  it("formats picker values", () => {
    expect(formatDisplay(floz, 4.5)).toBe("4.5\u00a0fl oz");
    expect(formatDisplay(specFor("lb"), 7 + 9 / 16)).toBe("7\u00a0lb 9\u00a0oz");
  });
});

describe("time format", () => {
  const evening = new Date(2026, 0, 5, 21, 5).getTime();
  const midnight = new Date(2026, 0, 5, 0, 5).getTime();

  it("follows the preference, not the locale", () => {
    expect(formatTimeOfDay(evening, "12h", "en-US")).toMatch(/^9:05\sPM$/u);
    expect(formatTimeOfDay(evening, "24h", "en-US")).toBe("21:05");
    expect(formatTimeOfDay(evening, "12h", "de-DE")).toMatch(/^9:05/);
    expect(formatTimeOfDay(evening, "24h", "en-GB")).toBe("21:05");
  });

  it("writes midnight as 00:05 / 12:05 AM, never 24:05", () => {
    expect(formatTimeOfDay(midnight, "24h", "en-US")).toBe("00:05");
    expect(formatTimeOfDay(midnight, "12h", "en-US")).toMatch(/^12:05\sAM$/u);
  });
});

describe("preferences", () => {
  it("fills missing or unknown values with defaults", () => {
    expect(normalizePrefs(undefined)).toEqual(DEFAULT_PREFS);
    expect(normalizePrefs({ volume: "gallons", time: "24h" })).toEqual({ ...DEFAULT_PREFS, time: "24h" });
  });
});
