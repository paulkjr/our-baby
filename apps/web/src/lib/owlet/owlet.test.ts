import { describe, expect, it } from "vitest";
import { newSleep } from "@/lib/events";
import { fixtureHistory, fixtureStates, FIXTURE_PREFIX } from "./fixtures";
import {
  classifySleepState,
  coveredUnion,
  detectSleep,
  downsample,
  parseHistory,
  summarize,
  type StatePoint,
} from "./history";
import { unloggedPeriods, matchPeriods } from "./match";
import { buildLive, discover, OWLET_ENTITY, STALE_MS, toNumber } from "./normalize";
import type { HaState } from "./types";

const NOW = Date.parse("2026-12-07T03:00:00Z");
const MIN = 60_000;
const p = FIXTURE_PREFIX;

const set = (states: HaState[], id: string, state: string, patch: Partial<HaState> = {}) =>
  states.map((s) => (s.entity_id === id ? { ...s, state, ...patch } : s));

describe("owlet discovery", () => {
  it("only allows Owlet sock entities", () => {
    expect(OWLET_ENTITY.test(`sensor.${p}_heart_rate`)).toBe(true);
    expect(OWLET_ENTITY.test(`binary_sensor.${p}_charging`)).toBe(true);
    expect(OWLET_ENTITY.test("light.kitchen")).toBe(false);
    expect(OWLET_ENTITY.test("camera.nursery_cam")).toBe(false);
    expect(OWLET_ENTITY.test("switch.owlet_sock_power")).toBe(false);
  });
  it("finds the sock prefix the way the HA card does", () => {
    const d = discover(fixtureStates("live", NOW));
    expect(d.prefix).toBe(p);
    expect(d.heartRateId).toBe(`sensor.${p}_heart_rate`);
    expect(d.sleepStateId).toBe(`sensor.${p}_sleep_state`);
    expect(d.ids.every((id) => OWLET_ENTITY.test(id))).toBe(true);
    expect(d.ids).not.toContain("light.kitchen");
  });
  it("parses numbers and treats unavailable / unknown as missing", () => {
    expect(toNumber("98")).toBe(98);
    expect(toNumber("unavailable")).toBeNull();
    expect(toNumber("unknown")).toBeNull();
    expect(toNumber("")).toBeNull();
    expect(toNumber("abc")).toBeNull();
  });
});

describe("owlet live status", () => {
  it("live: worn and reading, vitals with HA's units", () => {
    const l = buildLive(fixtureStates("live", NOW), NOW);
    expect(l.status).toBe("live");
    expect(l.heartRate).toMatchObject({ value: 132, unit: "bpm" });
    expect(l.spo2.value).toBe(98);
    expect(l.skinTemp).toMatchObject({ value: 95.2, unit: "°F" });
    expect(l.sleepState).toBe("light_sleep");
    expect(l.alerts).toEqual([]);
    expect(l.entityCount).toBeGreaterThan(10);
  });
  it("sock off on the base: charging, no vitals shown", () => {
    const l = buildLive(fixtureStates("charging", NOW), NOW);
    expect(l.status).toBe("charging");
    expect(l.heartRate.value).toBeNull();
    expect(l.spo2.value).toBeNull();
    expect(l.sleepState).toBeNull();
    expect(l.battery.value).toBe(100);
    expect(l.charging).toBe(true);
  });
  it("not worn", () => {
    expect(buildLive(fixtureStates("not-worn", NOW), NOW).status).toBe("not-worn");
  });
  it("offline when heart rate and base are both unavailable", () => {
    const l = buildLive(fixtureStates("offline", NOW), NOW);
    expect(l.status).toBe("offline");
    expect(l.battery.value).toBeNull();
    expect(l.charging).toBeNull();
  });
  it("no sock in Home Assistant", () => {
    const l = buildLive(fixtureStates("no-sock", NOW), NOW);
    expect(l.status).toBe("not-found");
    expect(l.entityCount).toBe(0);
  });
  it("an Owlet alert becomes a neutral pointer to the Owlet app, never an alarm of ours", () => {
    const l = buildLive(fixtureStates("alert", NOW), NOW);
    expect(l.status).toBe("alert");
    expect(l.alerts).toEqual(["Low battery"]);
    expect(l.detail).toContain("Check the Owlet app");
  });
  it("an unknown alert entity name is still detected", () => {
    const states = fixtureStates("live", NOW).concat({
      ...fixtureStates("live", NOW)[2],
      entity_id: `binary_sensor.${p}_preview_medium_priority_alarm`,
      state: "on",
    });
    expect(buildLive(states, NOW).alerts).toEqual(["Medium priority"]);
  });
  it("stale when HA says so", () => {
    const l = buildLive(fixtureStates("stale", NOW), NOW);
    expect(l.status).toBe("stale");
    expect(l.heartRate.value).toBeNull();
  });
  it("stale when no reading arrived for longer than the limit", () => {
    const old = new Date(NOW - STALE_MS - MIN).toISOString();
    let states = fixtureStates("live", NOW);
    for (const k of ["heart_rate", "o2_saturation"]) {
      states = set(states, `sensor.${p}_${k}`, k === "heart_rate" ? "132" : "98", { last_reported: old, last_updated: old });
    }
    states = set(states, `sensor.${p}_last_reading`, old);
    const l = buildLive(states, NOW);
    expect(l.status).toBe("stale");
    expect(l.heartRate.value).toBeNull();
    expect(l.lastReadingAt).toBe(old);
  });
  it("a steady heart rate is not stale while HA keeps reporting it", () => {
    const old = new Date(NOW - 30 * MIN).toISOString();
    const fresh = new Date(NOW - 10_000).toISOString();
    const states = set(fixtureStates("live", NOW), `sensor.${p}_heart_rate`, "132", { last_changed: old, last_updated: old, last_reported: fresh });
    expect(buildLive(states, NOW).status).toBe("live");
  });
  it("falls back to no unit when HA gives none for skin temperature", () => {
    const states = fixtureStates("live", NOW).map((s) =>
      s.entity_id === `sensor.${p}_skin_temperature` ? { ...s, attributes: {} } : s,
    );
    expect(buildLive(states, NOW).skinTemp).toMatchObject({ value: 95.2, unit: null });
  });
  it("movement is reported as unavailable when HA has no movement sensor", () => {
    expect(buildLive(fixtureStates("live", NOW), NOW).movementAvailable).toBe(false);
  });
});

const pts = (rows: [number, string][]): StatePoint[] => rows.map(([m, v]) => ({ t: NOW + m * MIN, v }));

describe("owlet history", () => {
  it("parses REST minimal responses and ignores junk", () => {
    const raw = [
      [
        { entity_id: `sensor.${p}_heart_rate`, state: "130", last_changed: "2026-12-07T02:00:00Z" },
        { state: "unavailable", last_changed: "2026-12-07T02:10:00Z" },
      ],
      "junk",
      [],
    ];
    const m = parseHistory(raw);
    expect([...m.keys()]).toEqual([`sensor.${p}_heart_rate`]);
    expect(m.get(`sensor.${p}_heart_rate`)!.map((x) => x.v)).toEqual(["130", "unavailable"]);
    expect(parseHistory({ nope: 1 }).size).toBe(0);
  });
  it("time-weights the average and skips gaps", () => {
    const h = pts([
      [0, "100"],
      [10, "unavailable"],
      [20, "200"],
      [30, "200"],
    ]);
    const { stats, coveredMs } = summarize(h, NOW, NOW + 40 * MIN);
    // 10 min of 100, 10 min gap, 20 min of 200
    expect(coveredMs).toBe(30 * MIN);
    expect(stats!.avg).toBeCloseTo((100 * 10 + 200 * 20) / 30);
    expect(stats!.min).toBe(100);
    expect(stats!.max).toBe(200);
  });
  it("no numeric values -> no stats (never invented)", () => {
    expect(summarize(pts([[0, "unavailable"]]), NOW, NOW + 10 * MIN).stats).toBeNull();
    expect(summarize([], NOW, NOW + 10 * MIN).stats).toBeNull();
  });
  it("clips values that started before the range", () => {
    const { coveredMs } = summarize(pts([[-30, "120"]]), NOW, NOW + 10 * MIN);
    expect(coveredMs).toBe(10 * MIN);
  });
  it("counts overlapping coverage of two sensors once", () => {
    const a = pts([[0, "120"], [10, "unavailable"]]);
    const b = pts([[5, "98"], [15, "unavailable"]]);
    expect(coveredUnion([a, b], NOW, NOW + 20 * MIN)).toBe(15 * MIN);
  });
  it("down-samples with held values and nulls in gaps", () => {
    const s = downsample(pts([[0, "100"], [5, "unavailable"]]), NOW, NOW + 10 * MIN, 3);
    expect(s.map((x) => x.v)).toEqual([100, null, null]);
    expect(downsample([], NOW, NOW + 10 * MIN, 3).map((x) => x.v)).toEqual([null, null, null]);
  });
});

describe("owlet sleep periods", () => {
  it("classifies the known sleep-state values", () => {
    expect(classifySleepState("light_sleep")).toBe("asleep");
    expect(classifySleepState("deep_sleep")).toBe("asleep");
    expect(classifySleepState("asleep")).toBe("asleep");
    expect(classifySleepState("awake")).toBe("awake");
    expect(classifySleepState("unavailable")).toBe("none");
    expect(classifySleepState("something_new")).toBe("none");
  });
  it("bridges a short waking and splits on a long one", () => {
    const s = pts([
      [0, "awake"],
      [10, "light_sleep"],
      [60, "awake"],
      [65, "deep_sleep"], // 5 min waking: bridged
      [120, "awake"],
      [180, "light_sleep"], // 60 min awake: new period
      [220, "awake"],
    ]);
    const periods = detectSleep(s, NOW, NOW + 240 * MIN);
    expect(periods).toHaveLength(2);
    expect(periods[0]).toMatchObject({
      start: new Date(NOW + 10 * MIN).toISOString(),
      end: new Date(NOW + 120 * MIN).toISOString(),
      awakeMs: 5 * MIN,
      ongoing: false,
    });
    expect(periods[1].start).toBe(new Date(NOW + 180 * MIN).toISOString());
  });
  it("a long data gap (sock off) ends a period; short ones are ignored", () => {
    const s = pts([
      [0, "light_sleep"],
      [30, "unavailable"],
      [33, "light_sleep"], // 3 min blip: bridged
      [60, "unavailable"],
      [90, "light_sleep"], // 30 min gap: split
      [120, "awake"],
    ]);
    expect(detectSleep(s, NOW, NOW + 130 * MIN)).toHaveLength(2);
  });
  it("drops very short periods and marks an ongoing one", () => {
    const s = pts([
      [0, "light_sleep"],
      [5, "awake"],
      [60, "deep_sleep"],
    ]);
    const periods = detectSleep(s, NOW, NOW + 100 * MIN);
    expect(periods).toHaveLength(1);
    expect(periods[0].ongoing).toBe(true);
  });
  it("test-data history is deterministic", () => {
    const a = fixtureHistory(NOW, NOW + 60 * MIN);
    const b = fixtureHistory(NOW, NOW + 60 * MIN);
    expect(a.heartRate).toEqual(b.heartRate);
    expect(detectSleep(a.sleep, NOW, NOW + 60 * MIN).length).toBeGreaterThan(0);
  });
});

describe("owlet periods vs the log (no double counting)", () => {
  const meta = (id: string) => ({ id, babyId: "b", by: "p", now: NOW });
  const period = (startMin: number, endMin: number) => ({
    start: new Date(NOW + startMin * MIN).toISOString(),
    end: new Date(NOW + endMin * MIN).toISOString(),
    awakeMs: 0,
    ongoing: false,
  });
  const logged = newSleep(meta("s1"), NOW, NOW + 90 * MIN, "nap");

  it("a period overlapping a logged sleep is attached to it", () => {
    const m = matchPeriods([period(5, 80)], [logged], NOW + 200 * MIN);
    expect(m[0].sessionId).toBe("s1");
    expect(unloggedPeriods([period(5, 80)], [logged], NOW + 200 * MIN)).toEqual([]);
  });
  it("a period with no logged sleep is offered, not counted", () => {
    expect(unloggedPeriods([period(120, 180)], [logged], NOW + 200 * MIN)).toHaveLength(1);
  });
  it("a tiny overlap does not count as logged", () => {
    expect(unloggedPeriods([period(85, 160)], [logged], NOW + 200 * MIN)).toHaveLength(1);
  });
  it("deleted sleeps don't hide a period", () => {
    const deleted = { ...logged, deletedAt: new Date(NOW).toISOString() };
    expect(unloggedPeriods([period(5, 80)], [deleted], NOW + 200 * MIN)).toHaveLength(1);
  });
  it("an ongoing period is never offered yet", () => {
    expect(unloggedPeriods([{ ...period(120, 180), ongoing: true }], [logged], NOW + 200 * MIN)).toEqual([]);
  });
});

describe("in-app demo", () => {
  it("only accepts known situations from the address", async () => {
    const { demoFromUrl } = await import("./demo");
    expect(demoFromUrl("http://x/api/owlet/live?demo=live")).toBe("live");
    expect(demoFromUrl("http://x/api/owlet/live?demo=charging")).toBe("charging");
    expect(demoFromUrl("http://x/api/owlet/live?demo=rejected")).toBeNull();
    expect(demoFromUrl("http://x/api/owlet/live")).toBeNull();
  });

  it("readings move over time but stay in a calm range, and sock-off has none", async () => {
    const { demoStates } = await import("./fixtures");
    const hr = (t: number) => Number(buildLive(demoStates("live", t), t).heartRate.value);
    const values = [0, 1, 2, 3, 4, 5].map((i) => hr(NOW + i * 60_000));
    expect(new Set(values).size).toBeGreaterThan(1);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(110);
      expect(v).toBeLessThanOrEqual(140);
    }
    const spo2 = Number(buildLive(demoStates("live", NOW), NOW).spo2.value);
    expect(spo2).toBeGreaterThanOrEqual(96);
    expect(spo2).toBeLessThanOrEqual(99);
    expect(buildLive(demoStates("not-worn", NOW), NOW).heartRate.value).toBeNull();
  });
});
