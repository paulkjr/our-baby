// Recorded-shape Home Assistant states for tests and for the development-only
// test mode (OWLET_FIXTURE=<kind> on the command line). These are NOT readings:
// any response built from them carries fixture: true, the UI labels it
// "Test data, not real readings", and nothing from it is ever saved.

import { mulberry32 } from "@/lib/prng";
import type { DemoKind } from "./demo";
import type { HaState } from "./types";
import type { StatePoint } from "./history";

export const FIXTURE_KINDS = ["live", "alert", "stale", "charging", "not-worn", "offline", "no-sock", "unreachable", "rejected"] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

export const FIXTURE_PREFIX = "bedroom_owlet_sock";

const iso = (t: number) => new Date(t).toISOString();

function st(id: string, state: string, at: number, unit?: string): HaState {
  return {
    entity_id: id,
    state,
    attributes: unit ? { unit_of_measurement: unit } : {},
    last_changed: iso(at),
    last_updated: iso(at),
    last_reported: iso(at),
  };
}

/** Owlet sock entities (plus two unrelated house entities that must be ignored). */
export function fixtureStates(kind: FixtureKind, now: number): HaState[] {
  const p = FIXTURE_PREFIX;
  const recent = now - 20_000;
  const worn = kind === "live" || kind === "alert" || kind === "stale";
  const dead = kind === "offline";
  const v = (live: string) => (dead ? "unavailable" : worn ? live : "unavailable");
  const b = (value: boolean) => (dead ? "unavailable" : value ? "on" : "off");

  const house = [st("light.kitchen", "on", now - 3_600_000), st("sensor.living_room_temperature", "21.5", now, "°C")];
  if (kind === "no-sock") return house;

  return [
    ...house,
    st(`sensor.${p}_heart_rate`, v("132"), recent, "bpm"),
    st(`sensor.${p}_o2_saturation`, v("98"), recent, "%"),
    st(`sensor.${p}_o2_saturation_10_minute_average`, v("98"), recent, "%"),
    st(`sensor.${p}_skin_temperature`, v("95.2"), recent, "°F"),
    st(`sensor.${p}_battery_percentage`, dead ? "unavailable" : worn ? "74" : "100", recent, "%"),
    st(`sensor.${p}_battery_remaining`, dead ? "unavailable" : worn ? "660" : "unknown", recent, "min"),
    st(`sensor.${p}_signal_strength`, dead ? "unavailable" : "-58", recent, "dBm"),
    st(`sensor.${p}_sleep_state`, v("light_sleep"), now - 25 * 60_000),
    st(`sensor.${p}_last_reading`, dead ? "unavailable" : iso(worn ? recent : now - 6 * 3_600_000), recent),
    st(`binary_sensor.${p}_charging`, b(kind === "charging"), now - 3_600_000),
    st(`binary_sensor.${p}_sock_off`, b(!worn), now - 3_600_000),
    st(`binary_sensor.${p}_base_station_on`, b(true), now - 86_400_000),
    st(`binary_sensor.${p}_data_stale`, b(kind === "stale"), now - 60_000),
    st(`binary_sensor.${p}_low_battery_alert`, b(kind === "alert"), now - 60_000),
    st(`binary_sensor.${p}_sock_disconnected_alert`, b(false), now - 86_400_000),
  ];
}

/**
 * Test history for one range: heart rate / SpO₂ every 30 s while "asleep", and a
 * sleep-state series. Deterministic per range so screenshots are stable.
 */
export function fixtureHistory(from: number, to: number): { heartRate: StatePoint[]; spo2: StatePoint[]; sleep: StatePoint[] } {
  const rnd = mulberry32(Math.floor(from / 60_000));
  const heartRate: StatePoint[] = [];
  const spo2: StatePoint[] = [];
  for (let t = from; t < to; t += 30_000) {
    heartRate.push({ t, v: String(Math.round(118 + rnd() * 22)) });
    spo2.push({ t, v: String(Math.round(96 + rnd() * 3)) });
  }
  const sleep: StatePoint[] = [];
  const span = to - from;
  sleep.push({ t: from, v: "awake" });
  sleep.push({ t: from + span * 0.1, v: "light_sleep" });
  sleep.push({ t: from + span * 0.3, v: "deep_sleep" });
  sleep.push({ t: from + span * 0.6, v: "awake" });
  sleep.push({ t: from + span * 0.62, v: "light_sleep" });
  sleep.push({ t: from + span * 0.9, v: "awake" });
  return { heartRate, spo2, sleep };
}

/**
 * Demo states (the in-app demo, see demo.ts): the test states, with heart rate and
 * SpO₂ drifting gently over time so the live screen looks alive.
 */
export function demoStates(kind: DemoKind, now: number): HaState[] {
  const rnd = mulberry32(Math.floor(now / 15_000));
  const t = now / 1000;
  const hr = String(Math.round(126 + 6 * Math.sin(t / 47) + 3 * Math.sin(t / 13) + (rnd() - 0.5) * 4));
  const o2 = String(Math.min(99, Math.max(96, Math.round(97.6 + Math.sin(t / 61) + (rnd() - 0.5)))));
  const avg = String(Math.min(99, Math.max(96, Math.round(97.6 + Math.sin(t / 300)))));
  return fixtureStates(kind, now).map((s) => {
    if (s.state === "unavailable") return s;
    if (s.entity_id.endsWith("_heart_rate")) return { ...s, state: hr };
    if (s.entity_id.endsWith("_o2_saturation")) return { ...s, state: o2 };
    if (s.entity_id.endsWith("_o2_saturation_10_minute_average")) return { ...s, state: avg };
    return s;
  });
}
