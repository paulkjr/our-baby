// Backup files: everything this browser holds about the baby (log entries, calendar
// plans, the baby's details and the names entries are logged under) in one JSON file.
// Accounts and pictures live on the server and are never in it. Device settings
// (theme, units, who is logging here) stay with the device in both import modes.
//
// A file is untrusted input: parseBackup rebuilds every entry from known fields only,
// and skips (and counts) anything that doesn't check out instead of failing the import.

import type {
  AppState,
  Baby,
  BabyEvent,
  BreastSegment,
  CalendarItem,
  Parent,
  SessionMonitoring,
  VitalSummary,
} from "./types";
import { MAX_BOTTLE_ML } from "./units";
import { dayKey } from "./time";

export const BACKUP_FORMAT = "our-baby-backup";
export const BACKUP_VERSION = 1;
/** Bigger than years of logging; anything larger is not one of ours. */
export const BACKUP_MAX_BYTES = 25 * 1024 * 1024;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  baby: Baby;
  parents: Parent[];
  events: BabyEvent[];
  items: CalendarItem[];
}

export type ImportMode = "merge" | "replace";

export function makeBackup(s: AppState, now: number): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    baby: s.baby,
    parents: s.parents,
    events: s.events,
    items: s.items,
  };
}

export const backupFileName = (now: number) => `our-baby-backup-${dayKey(now)}.json`;

// ---- reading a file ------------------------------------------------------------

export type Parsed =
  | { ok: true; backup: Backup; skipped: number }
  | { ok: false; error: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 100;
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => list.includes(v as T);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const MIN_T = Date.UTC(2000, 0, 1);
const MAX_T = Date.UTC(2100, 0, 1);
/** A real ISO time in a sane range, returned in the app's canonical form. */
function time(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) && t >= MIN_T && t < MAX_T ? new Date(t).toISOString() : null;
}
/** undefined = invalid, null = explicitly none. */
function maybeTime(v: unknown): string | null | undefined {
  if (v === null) return null;
  return time(v) ?? undefined;
}

const SOURCES = ["manual", "timer", "demo", "owlet"] as const;
const NOTE_MAX = 5000;

function parent(v: unknown): Parent | null {
  if (!isObj(v) || !id(v.id) || !str(v.name, 80) || !oneOf(v.tone, ["forest", "walnut"] as const)) return null;
  return { id: v.id, name: v.name, tone: v.tone };
}

function baby(v: unknown): Baby | null {
  if (!isObj(v) || !id(v.id) || !str(v.name, 80) || !v.name.trim()) return null;
  const birthAt = time(v.birthAt);
  if (!birthAt) return null;
  const measure = (m: unknown) => (num(m) && m > 0 && m < 100000 ? m : null);
  return { id: v.id, name: v.name, birthAt, birthWeightG: measure(v.birthWeightG), birthLengthCm: measure(v.birthLengthCm) };
}

function vital(v: unknown): VitalSummary | null | undefined {
  if (v === null) return null;
  if (!isObj(v) || !num(v.avg) || !num(v.min) || !num(v.max)) return undefined;
  return { avg: v.avg, min: v.min, max: v.max };
}

function monitoring(v: unknown): SessionMonitoring | undefined {
  if (!isObj(v) || v.source !== "owlet" || !num(v.coverage) || v.coverage < 0 || v.coverage > 1) return undefined;
  const savedAt = time(v.savedAt);
  const heartRate = vital(v.heartRate);
  const spo2 = vital(v.spo2);
  if (!savedAt || heartRate === undefined || spo2 === undefined) return undefined;
  return { source: "owlet", savedAt, coverage: v.coverage, heartRate, spo2 };
}

function segment(v: unknown): BreastSegment | null {
  if (!isObj(v) || !oneOf(v.side, ["L", "R"] as const)) return null;
  const startAt = time(v.startAt);
  const endAt = maybeTime(v.endAt);
  if (!startAt || endAt === undefined || (endAt !== null && endAt < startAt)) return null;
  return { side: v.side, startAt, endAt };
}

function event(v: unknown): BabyEvent | null {
  if (!isObj(v) || !id(v.id) || !id(v.babyId) || !id(v.createdBy) || !id(v.updatedBy)) return null;
  if (!str(v.note, NOTE_MAX) || !oneOf(v.source, SOURCES)) return null;
  if (!num(v.version) || !Number.isInteger(v.version) || v.version < 1) return null;
  const startAt = time(v.startAt);
  const endAt = maybeTime(v.endAt);
  const createdAt = time(v.createdAt);
  const updatedAt = time(v.updatedAt);
  const deletedAt = maybeTime(v.deletedAt);
  if (!startAt || endAt === undefined || !createdAt || !updatedAt || deletedAt === undefined) return null;
  if (endAt !== null && endAt < startAt) return null;
  const base = {
    id: v.id,
    babyId: v.babyId,
    startAt,
    endAt,
    note: v.note,
    createdBy: v.createdBy,
    updatedBy: v.updatedBy,
    createdAt,
    updatedAt,
    version: v.version,
    deletedAt,
    source: v.source,
  };
  const d = v.detail;
  if (!isObj(d)) return null;
  switch (v.type) {
    case "bottle":
      if (!num(d.amountMl) || d.amountMl <= 0 || d.amountMl > MAX_BOTTLE_ML) return null;
      if (!oneOf(d.content, ["formula", "breast_milk", "mixed"] as const)) return null;
      return { ...base, endAt: null, type: "bottle", detail: { amountMl: d.amountMl, content: d.content } };
    case "diaper":
      if (!oneOf(d.kind, ["wet", "dirty", "both"] as const) || typeof d.rash !== "boolean") return null;
      if (d.color !== null && !oneOf(d.color, ["yellow", "green", "brown", "other"] as const)) return null;
      if (d.consistency !== null && !oneOf(d.consistency, ["runny", "soft", "firm"] as const)) return null;
      return { ...base, endAt: null, type: "diaper", detail: { kind: d.kind, color: d.color, consistency: d.consistency, rash: d.rash } };
    case "sleep": {
      if (!oneOf(d.kind, ["nap", "night"] as const)) return null;
      const m = v.monitoring === undefined ? undefined : monitoring(v.monitoring);
      return { ...base, type: "sleep", detail: { kind: d.kind }, ...(m ? { monitoring: m } : {}) };
    }
    case "breastfeed": {
      if (!Array.isArray(d.segments) || d.segments.length === 0 || d.segments.length > 50) return null;
      const segments = d.segments.map(segment);
      if (segments.some((s) => s === null)) return null;
      // Only the last side can still be running, and only while the feed is.
      if (segments.slice(0, -1).some((s) => s!.endAt === null)) return null;
      if ((segments[segments.length - 1]!.endAt === null) !== (endAt === null)) return null;
      return { ...base, type: "breastfeed", detail: { segments: segments as BreastSegment[] } };
    }
    default:
      return null;
  }
}

function item(v: unknown): CalendarItem | null {
  if (!isObj(v) || !id(v.id) || !id(v.babyId) || !id(v.createdBy) || !id(v.updatedBy)) return null;
  if (!oneOf(v.kind, ["appointment", "vaccination", "other"] as const) || typeof v.allDay !== "boolean") return null;
  if (!str(v.title, 200) || !v.title.trim() || !str(v.location, 200) || !str(v.note, NOTE_MAX)) return null;
  if (!num(v.version) || !Number.isInteger(v.version) || v.version < 1) return null;
  const startAt = time(v.startAt);
  const endAt = maybeTime(v.endAt);
  const createdAt = time(v.createdAt);
  const updatedAt = time(v.updatedAt);
  const deletedAt = maybeTime(v.deletedAt);
  if (!startAt || endAt === undefined || !createdAt || !updatedAt || deletedAt === undefined) return null;
  if (endAt !== null && endAt < startAt) return null;
  return {
    id: v.id,
    babyId: v.babyId,
    kind: v.kind,
    title: v.title,
    startAt,
    endAt,
    allDay: v.allDay,
    location: v.location,
    note: v.note,
    createdBy: v.createdBy,
    updatedBy: v.updatedBy,
    createdAt,
    updatedAt,
    version: v.version,
    deletedAt,
  };
}

/** Same id twice: the newer edit wins. */
function newer<T extends { version: number; updatedAt: string }>(a: T, b: T): boolean {
  return a.version !== b.version ? a.version > b.version : a.updatedAt > b.updatedAt;
}

function dedupe<T extends { id: string; version: number; updatedAt: string }>(list: T[]): { list: T[]; dropped: number } {
  const byId = new Map<string, T>();
  for (const x of list) {
    const had = byId.get(x.id);
    if (!had || newer(x, had)) byId.set(x.id, x);
  }
  return { list: [...byId.values()], dropped: list.length - byId.size };
}

const running = (e: BabyEvent): e is Extract<BabyEvent, { type: "sleep" | "breastfeed" }> =>
  (e.type === "sleep" || e.type === "breastfeed") && e.endAt === null && e.deletedAt === null;

/** At most one running sleep and one running feed, like the app itself keeps: the latest-started stays. */
function oneRunningEach(events: BabyEvent[]): { list: BabyEvent[]; dropped: number } {
  const keep = new Map<string, string>();
  for (const e of events) {
    if (!running(e)) continue;
    const had = events.find((x) => x.id === keep.get(e.type));
    if (!had || e.startAt > had.startAt) keep.set(e.type, e.id);
  }
  const list = events.filter((e) => !running(e) || keep.get(e.type) === e.id);
  return { list, dropped: events.length - list.length };
}

/** The same checks, for the server's shared log: rebuilt from known fields only, or null. */
export { baby as checkBaby, event as checkEvent, item as checkItem, parent as checkParent };

export function parseBackup(text: string): Parsed {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file isn't an Our Baby backup (it can't be read)." };
  }
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) return { ok: false, error: "This file isn't an Our Baby backup." };
  if (!num(raw.version) || raw.version < 1) return { ok: false, error: "This backup file is damaged." };
  if (raw.version > BACKUP_VERSION) {
    return { ok: false, error: "This backup was made by a newer version of Our Baby. Update the app, then try again." };
  }
  const b = baby(raw.baby);
  const exportedAt = time(raw.exportedAt);
  if (!b || !exportedAt || !Array.isArray(raw.events) || !Array.isArray(raw.items) || !Array.isArray(raw.parents)) {
    return { ok: false, error: "This backup file is damaged." };
  }
  if (raw.events.length > 200000 || raw.items.length > 20000 || raw.parents.length > 200) {
    return { ok: false, error: "This backup file is too large to be one of ours." };
  }

  const evs = raw.events.map(event);
  const its = raw.items.map(item);
  const ps = raw.parents.map(parent);
  const e1 = dedupe(evs.filter((e): e is BabyEvent => e !== null));
  const e2 = oneRunningEach(e1.list);
  const i1 = dedupe(its.filter((i): i is CalendarItem => i !== null));
  const parents = [...new Map(ps.filter((p): p is Parent => p !== null).map((p) => [p.id, p])).values()];
  const skipped =
    evs.filter((e) => e === null).length + e1.dropped + e2.dropped + its.filter((i) => i === null).length + i1.dropped;

  return {
    ok: true,
    skipped,
    backup: { format: BACKUP_FORMAT, version: raw.version, exportedAt, baby: b, parents, events: e2.list, items: i1.list },
  };
}

// ---- bringing a file in --------------------------------------------------------

export interface ImportResult {
  state: AppState;
  /** Entries and calendar plans that weren't here before. */
  added: number;
  /** Ones that were here, replaced by a newer edit from the file. */
  updated: number;
  /** Demo entries and running timers from the file that were left out (merge only). */
  left: number;
}

/** Names from both, so every entry still shows who logged it. `first` wins on the same id. */
function joinParents(first: Parent[], second: Parent[]): Parent[] {
  const seen = new Set(first.map((p) => p.id));
  return [...first, ...second.filter((p) => !seen.has(p.id))];
}

/**
 * Adds the file to what's here, entry by entry: new ones come in, and one that is on
 * both sides keeps the newer edit (deletions included). The file's demo entries are
 * left out (demo ids repeat on every device), and so is a running timer when one of
 * the same kind is already running here. The baby, theme, units and current person stay.
 */
export function mergeBackup(s: AppState, b: Backup): ImportResult {
  let added = 0;
  let updated = 0;
  let left = 0;

  const events = new Map(s.events.map((e) => [e.id, e]));
  const isRunningHere = (type: string, except: string) =>
    [...events.values()].some((e) => e.type === type && e.id !== except && running(e));
  // Edits to entries already here first, so a timer stopped in the file frees its slot.
  const fromFile = [...b.events].sort((x, y) => Number(events.has(y.id)) - Number(events.has(x.id)));
  for (const f of fromFile) {
    if (f.source === "demo") {
      if (f.deletedAt === null) left++;
      continue;
    }
    const here = events.get(f.id);
    if (here && !newer(f, here)) continue;
    if (running(f) && isRunningHere(f.type, f.id)) {
      left++;
      continue;
    }
    events.set(f.id, { ...f, babyId: s.baby.id });
    if (here) updated++;
    else added++;
  }

  const items = new Map(s.items.map((i) => [i.id, i]));
  for (const f of b.items) {
    const here = items.get(f.id);
    if (here && !newer(f, here)) continue;
    items.set(f.id, { ...f, babyId: s.baby.id });
    if (here) updated++;
    else added++;
  }

  return {
    state: { ...s, parents: joinParents(s.parents, b.parents), events: [...events.values()], items: [...items.values()] },
    added,
    updated,
    left,
  };
}

/** Makes this device hold exactly the file's baby, log and calendar. Theme, units and who is logging here stay. */
export function replaceWithBackup(s: AppState, b: Backup): ImportResult {
  return {
    state: { ...s, baby: b.baby, parents: joinParents(b.parents, s.parents), events: b.events, items: b.items },
    added: b.events.length + b.items.length,
    updated: 0,
    left: 0,
  };
}

/** What the preview sheet shows before anything changes. */
export function describeBackup(b: Backup) {
  const live = <T extends { deletedAt: string | null }>(l: T[]) => l.filter((x) => x.deletedAt === null);
  const entries = live(b.events);
  return {
    babyName: b.baby.name,
    exportedAt: Date.parse(b.exportedAt),
    entries: entries.length,
    demoEntries: entries.filter((e) => e.source === "demo").length,
    plans: live(b.items).length,
  };
}
