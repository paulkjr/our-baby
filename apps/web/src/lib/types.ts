// Domain types. Shapes follow docs/PROJECT_PLAN.md §4 (event + typed detail,
// attribution, versioning, soft delete) so the later Postgres schema maps 1:1.
// Canonical units: millilitres (volume), grams (weight), centimetres (length),
// ISO-8601 UTC timestamps. Display units are a preference and never change
// stored values (see lib/units.ts).

export type EventType = "bottle" | "breastfeed" | "sleep" | "diaper";
export type Category = "feeding" | "sleep" | "diaper";
export type Side = "L" | "R";
export type BottleContent = "formula" | "breast_milk" | "mixed";
export type SleepKind = "nap" | "night";
export type DiaperKind = "wet" | "dirty" | "both";
export type DiaperColor = "yellow" | "green" | "brown" | "other";
export type DiaperConsistency = "runny" | "soft" | "firm";
export type ThemePref = "light" | "night" | "auto";
export type TimeFormat = "12h" | "24h";
export type VolumeUnit = "ml" | "floz";
export type WeightUnit = "kg" | "lb";
export type LengthUnit = "cm" | "in";

/** One global set of display preferences, applied everywhere in the app. */
export interface UnitPrefs {
  time: TimeFormat;
  volume: VolumeUnit;
  weight: WeightUnit;
  length: LengthUnit;
}

export interface Parent {
  id: string;
  name: string;
  tone: "forest" | "walnut";
}

export interface Baby {
  id: string;
  name: string;
  /** ISO timestamp. In demo mode this is computed relative to "now", never a real date. */
  birthAt: string;
  /** Canonical grams; null = not recorded. */
  birthWeightG: number | null;
  /** Canonical centimetres; null = not recorded. */
  birthLengthCm: number | null;
}

export interface BreastSegment {
  side: Side;
  startAt: string;
  endAt: string | null;
}

interface EventBase {
  id: string;
  babyId: string;
  startAt: string;
  /** null = point event (bottle, diaper) or a timer that is still running (sleep, breastfeed). */
  endAt: string | null;
  note: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
  /** "owlet" = a sleep the sock detected that a parent added to the log. */
  source: "manual" | "timer" | "demo" | "owlet";
}

export interface BottleEvent extends EventBase {
  type: "bottle";
  detail: { amountMl: number; content: BottleContent };
}

export interface BreastfeedEvent extends EventBase {
  type: "breastfeed";
  detail: { segments: BreastSegment[] };
}

export interface SleepEvent extends EventBase {
  type: "sleep";
  detail: { kind: SleepKind };
  /** Owlet readings saved for this session (sensor data, never used in totals). */
  monitoring?: SessionMonitoring;
}

export interface VitalSummary {
  avg: number;
  min: number;
  max: number;
}

/**
 * A compact summary of the Owlet readings during one recorded session, saved while
 * Home Assistant still has them (it keeps raw readings about 10 days).
 * Informational monitoring data, not a medical record.
 */
export interface SessionMonitoring {
  source: "owlet";
  savedAt: string;
  /** Share of the session (0–1) with a valid heart-rate or SpO₂ reading. */
  coverage: number;
  heartRate: VitalSummary | null;
  spo2: VitalSummary | null;
}

export interface DiaperEvent extends EventBase {
  type: "diaper";
  detail: {
    kind: DiaperKind;
    color: DiaperColor | null;
    consistency: DiaperConsistency | null;
    rash: boolean;
  };
}

export type BabyEvent = BottleEvent | BreastfeedEvent | SleepEvent | DiaperEvent;

export type CalendarItemKind = "appointment" | "vaccination" | "other";

/** Planned things that aren't log entries: check-ups, vaccinations, anything else. */
export interface CalendarItem {
  id: string;
  babyId: string;
  kind: CalendarItemKind;
  title: string;
  /** ISO. For all-day items: local midnight of that day. */
  startAt: string;
  /** ISO, or null for a single point in time / a single all-day date. */
  endAt: string | null;
  allDay: boolean;
  location: string;
  note: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface AppState {
  schema: number;
  baby: Baby;
  parents: Parent[];
  currentParentId: string;
  events: BabyEvent[];
  /** Calendar items (added after the first release; normalize() fills [] for older data). */
  items: CalendarItem[];
  theme: ThemePref;
  prefs: UnitPrefs;
}
