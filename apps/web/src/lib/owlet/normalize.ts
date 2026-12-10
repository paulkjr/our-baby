// Turns Home Assistant's Owlet entities into one honest snapshot. Pure: no I/O,
// no clock (now is passed in), so every case is unit-tested with recorded states.
//
// Discovery follows the existing Okie Motor card (okie-owlet.js): the sock prefix is
// the first sensor whose id contains "owlet" and "sock" and ends in _heart_rate.
// Status precedence follows the card's sockStatus, except that Our Baby never shows
// alarm colours: any Owlet alert becomes a neutral "check the Owlet app".

import type { HaState, OwletLive, OwletReading, OwletStatus } from "./types";

/** The only entities the server ever reads or forwards. */
export const OWLET_ENTITY = /^(sensor|binary_sensor)\.[a-z0-9_]*owlet[a-z0-9_]*sock[a-z0-9_]*$/;
const HEART_RATE = /^sensor\.([a-z0-9_]*owlet[a-z0-9_]*sock[a-z0-9_]*)_heart_rate$/;
const MOVEMENT = /^sensor\.[a-z0-9_]*owlet[a-z0-9_]*sock[a-z0-9_]*_movement$/;

/** No fresh reading for this long while worn = stale (HA's own data_stale also counts). */
export const STALE_MS = 5 * 60_000;

const DEAD = new Set(["unavailable", "unknown", "none", ""]);
export const isDead = (s: string | undefined | null): boolean => s == null || DEAD.has(s.toLowerCase());

export function toNumber(s: string | undefined | null): number | null {
  if (isDead(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const toTime = (s: string | undefined | null): number | null => {
  if (!s || isDead(s)) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
};

export interface Discovery {
  prefix: string | null;
  movementId: string | null;
  sleepStateId: string | null;
  heartRateId: string | null;
  spo2Id: string | null;
  ids: string[];
}

export function discover(states: HaState[]): Discovery {
  const ids = states.map((s) => s.entity_id).filter((id) => OWLET_ENTITY.test(id)).sort();
  const hr = ids.find((id) => HEART_RATE.test(id)) ?? null;
  const prefix = hr ? HEART_RATE.exec(hr)![1] : null;
  const has = (id: string) => (ids.includes(id) ? id : null);
  return {
    prefix,
    ids,
    heartRateId: hr,
    spo2Id: prefix ? has(`sensor.${prefix}_o2_saturation`) : null,
    sleepStateId: prefix ? has(`sensor.${prefix}_sleep_state`) : null,
    movementId: ids.find((id) => MOVEMENT.test(id)) ?? null,
  };
}

/** "low_battery" -> "Low battery" */
const humanize = (key: string) => {
  const s = key.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const EMPTY: OwletReading = { value: null, unit: null, at: null };

function emptyLive(status: OwletStatus, now: number, detail: string | null = null): OwletLive {
  return {
    status,
    detail: detail ?? STATUS_DETAIL[status],
    checkedAt: new Date(now).toISOString(),
    lastReadingAt: null,
    heartRate: EMPTY,
    spo2: EMPTY,
    spo2Avg10: EMPTY,
    skinTemp: EMPTY,
    movement: EMPTY,
    battery: EMPTY,
    batteryRemaining: EMPTY,
    signal: EMPTY,
    sleepState: null,
    charging: null,
    sockOff: null,
    baseOn: null,
    alerts: [],
    movementAvailable: false,
    entityCount: 0,
  };
}

/** A snapshot that carries only a status (HA not asked, or nothing found). */
export const statusOnly = (status: OwletStatus, now: number, detail?: string | null): OwletLive =>
  emptyLive(status, now, detail ?? null);

export const STATUS_DETAIL: Record<OwletStatus, string> = {
  live: "Readings are coming in from the sock.",
  alert: "The Owlet system is reporting an alert. Check the Owlet app.",
  stale: "The sock is on, but no fresh readings have arrived.",
  charging: "The sock is on the base, charging.",
  "not-worn": "The sock isn't being worn.",
  "base-off": "The Owlet base station is switched off.",
  offline: "Home Assistant has the sock, but its sensors are unavailable.",
  "not-found": "Home Assistant answered, but has no Owlet sock.",
  unreachable: "Home Assistant didn't answer.",
  "not-configured": "Home Assistant isn't connected to Our Baby yet.",
  "token-rejected": "Home Assistant refused the access token. Our Baby stopped asking until the token changes.",
  blocked: "Home Assistant refused this computer. Our Baby stopped asking.",
};

/** Builds the live snapshot from all states Home Assistant returned (others are ignored). */
export function buildLive(all: HaState[], now: number): OwletLive {
  const states = all.filter((s) => OWLET_ENTITY.test(s.entity_id));
  const d = discover(states);
  if (!d.prefix) return statusOnly("not-found", now);
  const p = d.prefix;
  const byId = new Map(states.map((s) => [s.entity_id, s]));
  const sensor = (k: string) => byId.get(`sensor.${p}_${k}`);
  const binary = (k: string) => byId.get(`binary_sensor.${p}_${k}`)?.state;
  const on = (k: string) => binary(k) === "on";
  const bool = (k: string): boolean | null => {
    const s = binary(k);
    return s === "on" ? true : s === "off" ? false : null;
  };

  const hr = sensor("heart_rate");
  const base = binary("base_station_on");

  // Any Owlet alert or alarm that is on. The exact entity names were never confirmed,
  // so match the pattern rather than a fixed list (and never claim "no alerts").
  const alerts = states
    .filter((s) => s.state === "on" && s.entity_id.startsWith(`binary_sensor.${p}_`) && /_(alert|alarm)$/.test(s.entity_id))
    .map((s) => humanize(s.entity_id.slice(`binary_sensor.${p}_`.length).replace(/_(alert|alarm)$/, "").replace(/^preview_/, "")))
    .sort();

  // Newest of: the sock's own "last reading" sensor and the last time HA received a
  // heart-rate / SpO₂ value (last_reported also moves when the value is unchanged).
  const reportedAt = (s?: HaState) => (s && !isDead(s.state) ? toTime(s.last_reported ?? s.last_updated) : null);
  const times = [toTime(sensor("last_reading")?.state), reportedAt(hr), reportedAt(sensor("o2_saturation"))].filter(
    (t): t is number => t !== null,
  );
  const lastReadingAt = times.length ? Math.max(...times) : null;

  const wornAndReading = !on("sock_off") && !on("data_stale") && !isDead(hr?.state);
  const freshEnough = lastReadingAt === null || now - lastReadingAt <= STALE_MS;

  let status: OwletStatus;
  if (isDead(hr?.state) && isDead(base)) status = "offline";
  else if (alerts.length) status = "alert";
  else if (on("charging")) status = "charging";
  else if (base === "off") status = "base-off";
  else if (on("sock_off") || isDead(hr?.state)) status = "not-worn";
  else if (on("data_stale") || !freshEnough) status = "stale";
  else status = "live";

  // Vitals only while the sock is worn and reading fresh values; a stale or idle
  // sock keeps HA's last number, which must not look current.
  const showVitals = wornAndReading && freshEnough && (status === "live" || status === "alert");
  const reading = (s: HaState | undefined, show: boolean, fallbackUnit: string | null): OwletReading => {
    const value = show ? toNumber(s?.state) : null;
    const unit = typeof s?.attributes?.unit_of_measurement === "string" ? (s.attributes.unit_of_measurement as string) : fallbackUnit;
    return { value, unit, at: value !== null && s ? (s.last_reported ?? s.last_updated) : null };
  };

  const movementState = d.movementId ? byId.get(d.movementId) : undefined;
  const sleepState = showVitals && !isDead(sensor("sleep_state")?.state) ? sensor("sleep_state")!.state : null;

  return {
    status,
    detail: status === "alert" ? `Owlet reports: ${alerts.join(", ")}. Check the Owlet app.` : STATUS_DETAIL[status],
    checkedAt: new Date(now).toISOString(),
    lastReadingAt: lastReadingAt !== null ? new Date(lastReadingAt).toISOString() : null,
    heartRate: reading(hr, showVitals, "bpm"),
    spo2: reading(sensor("o2_saturation"), showVitals, "%"),
    spo2Avg10: reading(sensor("o2_saturation_10_minute_average"), showVitals, "%"),
    skinTemp: reading(sensor("skin_temperature"), showVitals, null),
    movement: reading(movementState, showVitals, null),
    battery: reading(sensor("battery_percentage"), true, "%"),
    batteryRemaining: reading(sensor("battery_remaining"), true, null),
    signal: reading(sensor("signal_strength"), true, "dBm"),
    sleepState,
    charging: bool("charging"),
    sockOff: bool("sock_off"),
    baseOn: bool("base_station_on"),
    alerts,
    movementAvailable: !!movementState && !isDead(movementState.state),
    entityCount: d.ids.length,
  };
}
