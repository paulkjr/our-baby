// Measurement units and time format: one global preference set, applied everywhere.
//
// Storage is canonical: millilitres, grams and centimetres. The factors below are
// exact by definition, values are converted only to display or to read input, and
// a stored number is never rounded or rewritten because a preference changed.
// Only what is shown on screen is rounded.

import type { LengthUnit, TimeFormat, UnitPrefs, VolumeUnit, WeightUnit } from "./types";

/** US customary fluid ounce, exact. Baby bottles are marked in US fl oz. */
export const ML_PER_FL_OZ = 29.5735295625;
/** International avoirdupois pound, exact. */
export const G_PER_LB = 453.59237;
/** International inch, exact. */
export const CM_PER_IN = 2.54;

export const MAX_BOTTLE_ML = 500;

export const DEFAULT_PREFS: UnitPrefs = { time: "12h", volume: "ml", weight: "kg", length: "cm" };

const ALLOWED: { [K in keyof UnitPrefs]: readonly UnitPrefs[K][] } = {
  time: ["12h", "24h"],
  volume: ["ml", "floz"],
  weight: ["kg", "lb"],
  length: ["cm", "in"],
};

/** Fills missing or unknown values with defaults (older saved state, hand-edited storage). */
export function normalizePrefs(input: unknown): UnitPrefs {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const pick = <K extends keyof UnitPrefs>(k: K): UnitPrefs[K] =>
    (ALLOWED[k] as readonly unknown[]).includes(src[k]) ? (src[k] as UnitPrefs[K]) : DEFAULT_PREFS[k];
  return { time: pick("time"), volume: pick("volume"), weight: pick("weight"), length: pick("length") };
}

// ------------------------------------------------------------------ measures

export type Dimension = "volume" | "weight" | "length";
export type MeasureUnit = VolumeUnit | WeightUnit | LengthUnit;

export interface Part {
  value: string;
  unit: string;
}

/** Everything a display or a picker needs to know about one unit. All numbers are in display units. */
export interface MeasureSpec {
  dimension: Dimension;
  unit: MeasureUnit;
  /** Glyph shown after numbers: "ml", "fl oz", "kg"... */
  symbol: string;
  /** Long name for settings and screen readers. */
  name: string;
  /** Canonical units per one display unit (ml, g or cm). */
  factor: number;
  /** Picker grid: values snap to multiples of this, anchored at `min`. */
  step: number;
  /** Ruler: medium tick every `mid`, labelled long tick every `major`. */
  mid: number;
  major: number;
  min: number;
  max: number;
  /** Most decimals ever shown (trailing zeros are trimmed). */
  decimals: number;
  /** Ruler pixels between two steps. */
  gap: number;
  /** −/+ increment for steppers. */
  nudge: number;
  presets?: number[];
}

const SPECS: Record<MeasureUnit, MeasureSpec> = {
  ml: {
    dimension: "volume", unit: "ml", symbol: "ml", name: "Millilitres", factor: 1,
    step: 5, mid: 10, major: 50, min: 5, max: MAX_BOTTLE_ML, decimals: 0, gap: 12, nudge: 10,
    presets: [90, 120, 150, 180],
  },
  floz: {
    dimension: "volume", unit: "floz", symbol: "fl oz", name: "Fluid ounces", factor: ML_PER_FL_OZ,
    // Top of the grid stays inside the canonical cap (16.9 fl oz).
    step: 0.5, mid: 1, major: 1, min: 0.5, max: Math.floor(MAX_BOTTLE_ML / ML_PER_FL_OZ / 0.5) * 0.5, decimals: 1, gap: 26, nudge: 0.5,
    presets: [3, 4, 5, 6],
  },
  kg: {
    dimension: "weight", unit: "kg", symbol: "kg", name: "Kilograms", factor: 1000,
    step: 0.01, mid: 0.05, major: 0.1, min: 1, max: 15, decimals: 2, gap: 10, nudge: 0.01,
  },
  lb: {
    dimension: "weight", unit: "lb", symbol: "lb", name: "Pounds", factor: G_PER_LB,
    // One step = 1 oz; shown as "7 lb 9 oz".
    step: 1 / 16, mid: 0.5, major: 1, min: 2, max: 33, decimals: 2, gap: 10, nudge: 1 / 16,
  },
  cm: {
    dimension: "length", unit: "cm", symbol: "cm", name: "Centimetres", factor: 1,
    step: 0.1, mid: 0.5, major: 1, min: 30, max: 100, decimals: 1, gap: 10, nudge: 0.5,
  },
  in: {
    dimension: "length", unit: "in", symbol: "in", name: "Inches", factor: CM_PER_IN,
    step: 0.25, mid: 0.5, major: 1, min: 12, max: 40, decimals: 2, gap: 18, nudge: 0.25,
  },
};

export const specFor = (unit: MeasureUnit): MeasureSpec => SPECS[unit];

/** Removes floating-point noise (0.1 + 0.2) without touching real precision. */
const clean = (v: number) => Number(v.toFixed(9));

export const toDisplay = (spec: MeasureSpec, canonical: number): number => canonical / spec.factor;
export const toCanonical = (spec: MeasureSpec, display: number): number => display * spec.factor;

export const clampDisplay = (spec: MeasureSpec, v: number): number => Math.min(spec.max, Math.max(spec.min, v));

/** Nearest point on the picker grid, inside the range. */
export function snapDisplay(spec: MeasureSpec, v: number): number {
  const n = Math.round((v - spec.min) / spec.step);
  return clampDisplay(spec, clean(spec.min + n * spec.step));
}

export function isOnGrid(spec: MeasureSpec, v: number): boolean {
  return Math.abs(snapDisplay(spec, v) - v) < 1e-7;
}

/**
 * −/+ that lands on the `by` grid: 2.7 → 3.0 (not 3.2), 3.0 → 3.5. A press always
 * changes what is shown: 7.54 lb reads "7 lb 9 oz", so + goes to 7 lb 10 oz, not 7.5625 lb.
 */
export function nudgeDisplay(spec: MeasureSpec, v: number, dir: 1 | -1, by = spec.nudge): number {
  const k = v / by;
  let next = clampDisplay(spec, clean(dir > 0 ? (Math.floor(k + 1e-7) + 1) * by : (Math.ceil(k - 1e-7) - 1) * by));
  if (formatDisplay(spec, next) === formatDisplay(spec, v)) next = clampDisplay(spec, clean(next + dir * by));
  return next;
}

function trim(v: number, decimals: number): string {
  const s = (Math.abs(v) < 1e-9 ? 0 : v).toFixed(decimals);
  return decimals > 0 ? s.replace(/\.?0+$/, "") : s;
}

/** Display value split into number/unit pairs (units can be set smaller). */
export function displayParts(spec: MeasureSpec, display: number): Part[] {
  if (spec.unit === "lb") {
    // Round to whole ounces first so 7 lb 15.6 oz carries to 8 lb 0 oz.
    const totalOz = Math.max(0, Math.round(display * 16));
    return [
      { value: String(Math.floor(totalOz / 16)), unit: "lb" },
      { value: String(totalOz % 16), unit: "oz" },
    ];
  }
  return [{ value: trim(display, spec.decimals), unit: spec.symbol }];
}

/** "150 ml", "7 lb 9 oz". A no-break space keeps each number with its unit when text wraps. */
export const formatDisplay = (spec: MeasureSpec, display: number): string =>
  displayParts(spec, display)
    .map((p) => `${p.value}\u00a0${p.unit}`)
    .join(" ");

/** Short ruler label for a tick value. */
export function tickLabel(spec: MeasureSpec, v: number): string {
  return spec.unit === "kg" ? v.toFixed(1) : trim(v, spec.decimals);
}

// ------------------------------------------------------------------ time

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Time of day in the chosen format, whatever the device locale says:
 * "9:05 PM" / "21:05". hourCycle h23 (not hour12: false) so midnight is 00:05, never 24:05.
 */
export function formatTimeOfDay(t: number, fmt: TimeFormat, locale?: string): string {
  const key = `${locale ?? ""}|${fmt}`;
  let f = timeFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(
      locale,
      fmt === "24h" ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { hour: "numeric", minute: "2-digit", hourCycle: "h12" },
    );
    timeFormatters.set(key, f);
  }
  return f.format(t);
}

// ------------------------------------------------------------------ bound formatters

export interface Units {
  prefs: UnitPrefs;
  spec: { volume: MeasureSpec; weight: MeasureSpec; length: MeasureSpec };
  /** Time of day: "9:05 PM" or "21:05". */
  time: (t: number) => string;
  /** Canonical ml → "120 ml" / "4 fl oz". */
  volume: (ml: number) => string;
  /** Canonical g → "3.42 kg" / "7 lb 9 oz". */
  weight: (g: number) => string;
  /** Canonical cm → "51 cm" / "20.08 in". */
  length: (cm: number) => string;
  /** Canonical value → parts in the preferred unit of that dimension. */
  parts: (dimension: Dimension, canonical: number) => Part[];
}

export function makeUnits(prefs: UnitPrefs, locale?: string): Units {
  const spec = { volume: SPECS[prefs.volume], weight: SPECS[prefs.weight], length: SPECS[prefs.length] };
  const fmt = (s: MeasureSpec) => (canonical: number) => formatDisplay(s, toDisplay(s, canonical));
  return {
    prefs,
    spec,
    time: (t) => formatTimeOfDay(t, prefs.time, locale),
    volume: fmt(spec.volume),
    weight: fmt(spec.weight),
    length: fmt(spec.length),
    parts: (d, canonical) => displayParts(spec[d], toDisplay(spec[d], canonical)),
  };
}
