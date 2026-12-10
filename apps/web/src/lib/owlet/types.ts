// Owlet monitoring data as Our Baby's own server hands it to the browser.
// The browser never talks to Home Assistant and never sees its address or token.
// Every value can be null: null means "not known right now" and is shown as "--".
// Nothing here is ever estimated, interpolated or invented.

/** A Home Assistant state object, as returned by its REST API. */
export interface HaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
  /** HA 2024.3+: last time the integration wrote a value, even an unchanged one. */
  last_reported?: string;
}

/**
 * One connection status for the whole sock, most specific first.
 * Our Baby reports what the Owlet system says; it never raises its own alarms.
 */
export type OwletStatus =
  | "live" // worn and sending fresh readings
  | "alert" // Owlet itself reports an alert: we only point to the Owlet app
  | "stale" // worn, but no fresh readings
  | "charging" // on the base, charging
  | "not-worn" // sock off / not on the foot
  | "base-off" // base station switched off
  | "offline" // HA has the sock, but its sensors are unavailable
  | "not-found" // HA answered, but has no Owlet sock
  | "unreachable" // HA or the network did not answer
  | "not-configured" // no HA address / token on this server yet
  | "token-rejected" // HA refused the token (401); no further calls until it changes
  | "blocked"; // HA refused this computer (403), possibly an IP ban

export interface OwletReading {
  value: number | null;
  /** Unit as Home Assistant reports it (e.g. "bpm", "%", "°F"); null if HA gives none. */
  unit: string | null;
  /** When HA last received this value (ISO). */
  at: string | null;
}

export interface OwletLive {
  status: OwletStatus;
  /** One plain sentence about the status, or a technical reason for "unreachable". */
  detail: string | null;
  /** When Our Baby's server last asked Home Assistant (ISO). */
  checkedAt: string;
  /** When the sock last sent a reading, if known (ISO). */
  lastReadingAt: string | null;
  /** Vitals are only filled while the sock is worn and reading; otherwise null. */
  heartRate: OwletReading;
  spo2: OwletReading;
  spo2Avg10: OwletReading;
  skinTemp: OwletReading;
  movement: OwletReading;
  /** Device values: shown whenever HA has them. */
  battery: OwletReading;
  batteryRemaining: OwletReading;
  signal: OwletReading;
  /** Sleep state exactly as the Owlet integration reports it (e.g. "light_sleep"). */
  sleepState: string | null;
  charging: boolean | null;
  sockOff: boolean | null;
  baseOn: boolean | null;
  /** Readable names of Owlet alerts that are currently on ("Low battery"). */
  alerts: string[];
  /** false when HA has no movement sensor enabled for the sock. */
  movementAvailable: boolean;
  /** Number of Owlet sock entities Home Assistant exposes. */
  entityCount: number;
  /** Test or demo data. The UI must label it and never store anything from it. */
  fixture?: boolean;
  /** The in-app demo (a kind of fixture), switched on from the app. */
  demo?: boolean;
}

export interface VitalStats {
  avg: number;
  min: number;
  max: number;
  samples: number;
}

export interface SeriesPoint {
  t: number;
  v: number | null;
}

/** Result of a history query: "ok", or the reason Home Assistant couldn't be asked. */
export type OwletQueryStatus = "ok" | OwletStatus;

/** Readings during one time range (a sleep session). */
export interface OwletVitals {
  status: OwletQueryStatus;
  detail: string | null;
  from: string;
  to: string;
  /** Share of the range (0–1) with a valid heart-rate or SpO₂ reading. */
  coverage: number;
  heartRate: VitalStats | null;
  spo2: VitalStats | null;
  heartRateUnit: string;
  /** Down-sampled series for a small chart (value held until the next change). */
  heartRateSeries: SeriesPoint[];
  spo2Series: SeriesPoint[];
  fixture?: boolean;
  demo?: boolean;
}

/** A period the sock's sleep state reported as asleep. Never counted on its own. */
export interface OwletSleepPeriod {
  start: string;
  end: string;
  /** Awake time inside the period (short wakings that were bridged). */
  awakeMs: number;
  /** Still asleep at the end of the range. */
  ongoing: boolean;
}

export interface OwletSleep {
  status: OwletQueryStatus;
  detail: string | null;
  from: string;
  to: string;
  periods: OwletSleepPeriod[];
  /** false when HA has no sleep-state sensor for the sock. */
  available: boolean;
  fixture?: boolean;
  demo?: boolean;
}

/** Statuses where Home Assistant could not be asked at all. */
export const NO_DATA_STATUSES: ReadonlySet<OwletStatus> = new Set([
  "unreachable",
  "not-configured",
  "token-rejected",
  "blocked",
  "not-found",
]);
