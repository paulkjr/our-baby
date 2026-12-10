"use client";

// The phone's side of the shared log (phase B). The family's entries, calendar plans
// and baby details live on Our Baby's server; this keeps:
// - the server's copy as last heard (localStorage "our-baby:log:v1"), so the app opens
//   at once and works without signal;
// - this phone's changes that the server hasn't confirmed yet ("our-baby:outbox:v1"),
//   sent by lib/sync.ts and never lost on a reload;
// - this device's own settings: theme and units ("our-baby:device:v1").
// Screens read one AppState, as before: the server's copy with the unsent changes on top.
//
// The browser-only log from before sharing ("our-baby:state:v1") is never changed or
// deleted; a parent can move its real entries to the server from Settings.
//
// Read through useSyncExternalStore with a null server snapshot, so nothing time-based
// renders on the server and hydration never mismatches.

import { useMemo, useSyncExternalStore } from "react";
import type { Role } from "@/lib/auth/shared";
import type {
  AppState,
  Baby,
  BabyEvent,
  BottleContent,
  CalendarItem,
  CalendarItemKind,
  BreastSegment,
  DiaperColor,
  DiaperConsistency,
  DiaperKind,
  Parent,
  SessionMonitoring,
  Side,
  SleepKind,
  ThemePref,
  UnitPrefs,
} from "./types";
import * as ev from "./events";
import { SCHEMA } from "./demo-data";
import { applyAnswer, emptyCopy, overlay, queue, type Delta, type Pending, type Result, type ServerCopy } from "./log-sync";
import { DEFAULT_PREFS, makeUnits, normalizePrefs, type Units } from "./units";
import { iso } from "./time";

const LEGACY_KEY = `our-baby:state:v${SCHEMA}`;
const LOG_KEY = "our-baby:log:v1";
const OUTBOX_KEY = "our-baby:outbox:v1";
const DEVICE_KEY = "our-baby:device:v1";
const MOVED_KEY = "our-baby:moved:v1";
export const THEME_KEY = "our-baby:theme";

export type LogStatus = "loading" | "setup" | "ready";

/** The signed-in person, as the log needs them. */
export interface Person extends Parent {
  role: Role;
}

interface Device {
  theme: ThemePref;
  prefs: UnitPrefs;
}

let started = false;
let server: ServerCopy | null = null;
let pending = new Map<string, Pending>();
let device: Device = { theme: "light", prefs: DEFAULT_PREFS };
let me: Person | null = null;
let view: AppState | null = null;
let status: LogStatus = "loading";
const listeners = new Set<() => void>();
const changeListeners = new Set<() => void>();
const noticeListeners = new Set<(message: string) => void>();

// ---- storage ---------------------------------------------------------------------

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked or full: keep working in memory.
  }
}

const saveServer = () => server && writeJson(LOG_KEY, server);
const savePending = () => server && writeJson(OUTBOX_KEY, { user: server.user, changes: [...pending.values()] });
function saveDevice() {
  writeJson(DEVICE_KEY, device);
  try {
    window.localStorage.setItem(THEME_KEY, device.theme);
  } catch {}
}

/** The browser-only log from before sharing, if this browser has one. */
export function legacyState(): AppState | null {
  if (typeof window === "undefined") return null;
  const s = readJson<AppState>(LEGACY_KEY);
  return s && s.schema === SCHEMA && Array.isArray(s.events) ? { ...s, items: Array.isArray(s.items) ? s.items : [] } : null;
}

function loadFromStorage() {
  const d = readJson<Partial<Device>>(DEVICE_KEY);
  const old = d ? null : legacyState();
  const theme = d?.theme ?? old?.theme ?? (window.localStorage.getItem(THEME_KEY) as ThemePref | null) ?? "light";
  device = { theme: ["light", "night", "auto"].includes(theme) ? theme : "light", prefs: normalizePrefs(d?.prefs ?? old?.prefs) };
  if (!d) saveDevice();

  const s = readJson<ServerCopy>(LOG_KEY);
  server = s && typeof s.user === "string" && Array.isArray(s.events) && Array.isArray(s.items) ? s : null;
  const o = readJson<{ user: string; changes: Pending[] }>(OUTBOX_KEY);
  pending = new Map(server && o?.user === server.user && Array.isArray(o.changes) ? o.changes.map((p) => [`${p.kind}:${p.id}`, p]) : []);
}

function ensureStarted() {
  if (started) return;
  started = true;
  loadFromStorage();
  recompute();
  // Another tab of this app changed something.
  window.addEventListener("storage", (e) => {
    if (e.key !== LOG_KEY && e.key !== OUTBOX_KEY && e.key !== DEVICE_KEY) return;
    const user = server?.user;
    loadFromStorage();
    if (user && server?.user !== user) {
      server = emptyCopy(user);
      pending = new Map();
    }
    recompute();
    emit();
  });
}

// ---- the view the screens read -----------------------------------------------------

function recompute() {
  const v = server ? overlay(server, pending) : null;
  status = !server || (!server.loaded && !v?.baby) ? "loading" : v?.baby ? "ready" : "setup";
  if (!server || !v?.baby) {
    view = null;
    return;
  }
  const people = me && !server.people.some((p) => p.id === me!.id) ? [...server.people, { id: me.id, name: me.name, tone: me.tone }] : server.people;
  view = {
    schema: SCHEMA,
    baby: v.baby,
    parents: people,
    currentParentId: me?.id ?? server.user,
    events: v.events,
    items: v.items,
    theme: device.theme,
    prefs: device.prefs,
  };
}

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  ensureStarted();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AppState | null {
  ensureStarted();
  return view;
}

const nothing = () => null;

/** Current state for event handlers once the log is ready (never call during render). */
export function getState(): AppState {
  const s = getSnapshot();
  if (!s) throw new Error("The log isn't ready yet");
  return s;
}

/** null during server render, hydration, and until the log (with the baby's details) is here. */
export function useAppState(): AppState | null {
  return useSyncExternalStore(subscribe, getSnapshot, nothing);
}

/** For components rendered only once the log is ready (inside <ClientData>). */
export function useData(): AppState {
  const s = useAppState();
  if (!s) throw new Error("useData() used before the log was ready");
  return s;
}

/** "loading" until the first answer (or a saved copy), then "setup" while the baby has no details yet. */
export function useLogStatus(): LogStatus | null {
  return useSyncExternalStore(subscribe, () => (ensureStarted(), status), nothing);
}

/** This device's theme (available before the log is). */
export function useTheme(): ThemePref | null {
  return useSyncExternalStore(subscribe, () => (ensureStarted(), device.theme), nothing);
}

/** The family's log is the sample (demo) one, until a parent starts for real. */
export function useDemo(): boolean {
  return useSyncExternalStore(subscribe, () => (ensureStarted(), server?.demo === true), () => false);
}

/** How many of this phone's changes haven't reached the server yet. */
export function usePendingCount(): number {
  return useSyncExternalStore(subscribe, () => (ensureStarted(), pending.size), () => 0);
}

/** Formatters bound to the global unit and time preferences. Re-renders when they change. */
export function useUnits(): Units {
  const { prefs } = useData();
  return useMemo(() => makeUnits(prefs), [prefs]);
}

/** For event handlers (toasts etc.) that run outside render. */
export const currentUnits = (): Units => makeUnits(device.prefs);

// ---- messages and the sync engine's side --------------------------------------------

/** Things the person should hear about (a change the server didn't take). */
export function onNotice(fn: (message: string) => void) {
  noticeListeners.add(fn);
  return () => {
    noticeListeners.delete(fn);
  };
}
function notice(message: string) {
  for (const l of noticeListeners) l(message);
}

/** Called after every local change to the log (lib/sync.ts sends it). */
export function onLocalChange(fn: () => void) {
  changeListeners.add(fn);
  return () => {
    changeListeners.delete(fn);
  };
}
function changed() {
  for (const l of changeListeners) l();
}

export const pendingCount = () => pending.size;

/** What to send and from where, or null before anyone is signed in. */
export function syncSnapshot(): { user: string; epoch: string | null; seq: number; sent: Pending[] } | null {
  ensureStarted();
  if (!server || !me || server.user !== me.id) return null;
  return { user: server.user, epoch: server.epoch, seq: server.seq, sent: [...pending.values()].slice(0, 200) };
}

/** The server's answer to what was sent. */
export function receive(user: string, sent: Pending[], results: Result[], delta: Delta) {
  if (!server || server.user !== user) return;
  const r = applyAnswer(server, pending, sent, results, delta);
  server = r.server;
  pending = r.pending;
  saveServer();
  savePending();
  recompute();
  emit();
  for (const n of r.notices) notice(n);
}

/** The person signed in on this phone. Someone else's saved copy is set aside. */
export function bindUser(person: Person) {
  ensureStarted();
  me = person;
  if (!server || server.user !== person.id) {
    server = emptyCopy(person.id);
    pending = new Map();
    saveServer();
    savePending();
  }
  recompute();
  emit();
}

/** Forgets the shared log on this phone (signing out). Device settings stay. */
export function clearLocalLog() {
  try {
    window.localStorage.removeItem(LOG_KEY);
    window.localStorage.removeItem(OUTBOX_KEY);
  } catch {}
  server = null;
  pending = new Map();
  me = null;
  recompute();
  emit();
}

/** Forgets this phone's unsent changes (they belonged to a log that was just cleared). */
export function dropPending() {
  pending = new Map();
  savePending();
  recompute();
  emit();
}

export const isMoved = () => typeof window !== "undefined" && window.localStorage.getItem(MOVED_KEY) !== null;
export function markMoved() {
  try {
    window.localStorage.setItem(MOVED_KEY, new Date().toISOString());
  } catch {}
  emit();
}

// ---- changes ---------------------------------------------------------------------

function commit(next: AppState) {
  const cur = view;
  if (!cur || !server || next === cur) return;
  if (next.events !== cur.events || next.items !== cur.items || next.baby !== cur.baby) {
    if (me?.role === "viewer") {
      notice("Viewers can see the log but not change it.");
      return;
    }
    pending = queue(pending, server, cur, next);
    savePending();
    recompute();
    emit();
    changed();
  }
}

function mutateEvents(fn: (events: BabyEvent[], meta: { by: string; now: number; babyId: string }) => BabyEvent[]) {
  const s = getSnapshot();
  if (!s) return;
  const events = fn(s.events, { by: s.currentParentId, now: Date.now(), babyId: s.baby.id });
  if (events !== s.events) commit({ ...s, events });
}

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID needs a secure context; fall back to getRandomValues elsewhere.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function add(build: (meta: ev.Meta) => BabyEvent): string {
  const id = newId();
  mutateEvents((events, m) => ev.addEvent(events, build({ id, babyId: m.babyId, by: m.by, now: m.now })));
  return id;
}

export const actions = {
  logBottle(at: number, amountMl: number, content: BottleContent, note = "") {
    return add((m) => ev.newBottle({ ...m, note }, at, amountMl, content));
  },
  logDiaper(
    at: number,
    kind: DiaperKind,
    extra: { color?: DiaperColor | null; consistency?: DiaperConsistency | null; rash?: boolean } = {},
    note = "",
  ) {
    return add((m) => ev.newDiaper({ ...m, note }, at, kind, extra));
  },
  logSleep(start: number, end: number, kind: SleepKind, note = "") {
    return add((m) => ev.newSleep({ ...m, note }, start, end, kind));
  },
  logBreast(segments: BreastSegment[], note = "") {
    return add((m) => ev.newBreastfeed({ ...m, note }, segments));
  },
  startSleep(kind: SleepKind, startAt?: number): string | null {
    const s = getSnapshot();
    if (!s || ev.runningOf(s.events, "sleep")) return null;
    const id = newId();
    mutateEvents((events, m) => ev.startSleep(events, { id, babyId: m.babyId, by: m.by, now: m.now }, kind, startAt));
    return id;
  },
  startBreast(side: Side): string | null {
    const s = getSnapshot();
    if (!s || ev.runningOf(s.events, "breastfeed")) return null;
    const id = newId();
    mutateEvents((events, m) => ev.startBreast(events, { id, babyId: m.babyId, by: m.by, now: m.now }, side));
    return id;
  },
  switchSide() {
    const s = getSnapshot();
    const running = s && ev.runningOf(s.events, "breastfeed");
    if (running) mutateEvents((events, m) => ev.switchSide(events, running.id, m.by, m.now));
  },
  /** Stops the running timer of that type; returns its id (for Undo / edit). */
  stop(type: "sleep" | "breastfeed"): string | null {
    const s = getSnapshot();
    const running = !s ? null : type === "sleep" ? ev.runningOf(s.events, "sleep") : ev.runningOf(s.events, "breastfeed");
    if (!running) return null;
    mutateEvents((events, m) => ev.stopTimer(events, running.id, m.by, m.now));
    return running.id;
  },
  /** Re-opens a timer that was just stopped (Undo of "stop"). */
  resume(id: string) {
    mutateEvents((events, m) =>
      ev.updateEvent(
        events,
        id,
        (e) => {
          if (e.type === "sleep") return { ...e, endAt: null };
          if (e.type === "breastfeed") {
            const segs = e.detail.segments.map((s, i, a) => (i === a.length - 1 ? { ...s, endAt: null } : s));
            return { ...e, endAt: null, detail: { segments: segs } };
          }
          return e;
        },
        m.by,
        m.now,
      ),
    );
  },
  update(id: string, fn: (e: BabyEvent) => BabyEvent) {
    mutateEvents((events, m) => ev.updateEvent(events, id, fn, m.by, m.now));
  },
  remove(id: string) {
    mutateEvents((events, m) => ev.softDelete(events, id, m.by, m.now));
  },
  restore(id: string) {
    mutateEvents((events, m) => ev.restore(events, id, m.by, m.now));
  },
  /** A sleep the Owlet sock detected, added to the log by a parent. */
  logOwletSleep(start: number, end: number, kind: SleepKind) {
    return add((m) => ev.newSleep({ ...m, source: "owlet" }, start, end, kind));
  },
  /**
   * Saves the Owlet summary on a recorded session. Sensor data, not a parent's edit,
   * so the attribution (updatedBy/updatedAt) is left alone. Demo sessions never get one,
   * and viewers (who can't change the log) don't save it either.
   */
  attachMonitoring(id: string, monitoring: SessionMonitoring) {
    if (me?.role === "viewer") return;
    mutateEvents((events) =>
      events.some((e) => e.id === id && e.type === "sleep" && e.source !== "demo")
        ? events.map((e) => (e.id === id && e.type === "sleep" ? { ...e, monitoring, version: e.version + 1 } : e))
        : events,
    );
  },
  addItem(input: { kind: CalendarItemKind; title: string; startAt: number; endAt: number | null; allDay: boolean; location?: string; note?: string }) {
    const s = getSnapshot();
    if (!s) return "";
    const now = Date.now();
    const id = newId();
    const item: CalendarItem = {
      id,
      babyId: s.baby.id,
      kind: input.kind,
      title: input.title.trim(),
      startAt: iso(input.startAt),
      endAt: input.endAt === null ? null : iso(Math.max(input.endAt, input.startAt)),
      allDay: input.allDay,
      location: (input.location ?? "").trim(),
      note: (input.note ?? "").trim(),
      createdBy: s.currentParentId,
      updatedBy: s.currentParentId,
      createdAt: iso(now),
      updatedAt: iso(now),
      version: 1,
      deletedAt: null,
    };
    commit({ ...s, items: [...s.items, item] });
    return id;
  },
  updateItem(id: string, patch: Partial<Pick<CalendarItem, "kind" | "title" | "startAt" | "endAt" | "allDay" | "location" | "note">>) {
    const s = getSnapshot();
    if (!s || !s.items.some((i) => i.id === id)) return;
    const now = Date.now();
    commit({
      ...s,
      items: s.items.map((i) =>
        i.id === id ? { ...i, ...patch, version: i.version + 1, updatedBy: s.currentParentId, updatedAt: iso(now) } : i,
      ),
    });
  },
  removeItem(id: string) {
    const s = getSnapshot();
    if (!s || !s.items.some((i) => i.id === id && i.deletedAt === null)) return;
    const now = iso(Date.now());
    commit({
      ...s,
      items: s.items.map((i) =>
        i.id === id ? { ...i, deletedAt: now, version: i.version + 1, updatedBy: s.currentParentId, updatedAt: now } : i,
      ),
    });
  },
  restoreItem(id: string) {
    const s = getSnapshot();
    if (!s || !s.items.some((i) => i.id === id && i.deletedAt !== null)) return;
    const now = iso(Date.now());
    commit({
      ...s,
      items: s.items.map((i) =>
        i.id === id ? { ...i, deletedAt: null, version: i.version + 1, updatedBy: s.currentParentId, updatedAt: now } : i,
      ),
    });
  },
  /** This device's theme (works before the log is ready too). */
  setTheme(theme: ThemePref) {
    ensureStarted();
    if (device.theme === theme) return;
    device = { ...device, theme };
    saveDevice();
    recompute();
    emit();
  },
  /** Display preferences only (this device); stored measurements are never touched. */
  setPrefs(patch: Partial<UnitPrefs>) {
    ensureStarted();
    const prefs = normalizePrefs({ ...device.prefs, ...patch });
    if (!(Object.keys(prefs) as (keyof UnitPrefs)[]).some((k) => prefs[k] !== device.prefs[k])) return;
    device = { ...device, prefs };
    saveDevice();
    recompute();
    emit();
  },
  /** Birth weight (g) / length (cm) in canonical units; null clears it. */
  setBabyMeasure(field: "birthWeightG" | "birthLengthCm", value: number | null) {
    const s = getSnapshot();
    if (!s) return;
    const v = value === null ? null : Number.isFinite(value) && value > 0 ? value : s.baby[field];
    if (v !== s.baby[field]) commit({ ...s, baby: { ...s.baby, [field]: v } });
  },
  /** The baby's name and birth (parents). Works before the log is ready: it sets the baby up. */
  setBaby(details: Pick<Baby, "name" | "birthAt">) {
    ensureStarted();
    if (!server) return;
    if (me?.role !== "parent") {
      notice("Only a parent can change the baby's details.");
      return;
    }
    const cur = overlay(server, pending);
    const baby: Baby = {
      id: cur.baby?.id ?? "new",
      name: details.name.trim(),
      birthAt: details.birthAt,
      birthWeightG: cur.baby?.birthWeightG ?? null,
      birthLengthCm: cur.baby?.birthLengthCm ?? null,
    };
    pending = queue(pending, server, cur, { ...cur, baby });
    savePending();
    recompute();
    emit();
    changed();
  },
};
