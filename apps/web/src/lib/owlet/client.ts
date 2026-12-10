"use client";

// Browser side of the Owlet link. One shared poller for the whole app: it asks
// Our Baby's own server (never Home Assistant) every 15 s, only while at least one
// screen shows Owlet data and the tab is visible.

import { useSyncExternalStore } from "react";
import { toLogin } from "@/lib/auth/client";
import { isDemoKind, type DemoKind } from "./demo";
import { statusOnly } from "./normalize";
import type { OwletLive, OwletSleep, OwletVitals } from "./types";

export const POLL_MS = 15_000;

export interface LiveState {
  data: OwletLive | null;
  loading: boolean;
}

let state: LiveState = { data: null, loading: false };
const SERVER: LiveState = { data: null, loading: false };
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;
let fetchedAt = 0;

// ---- the demo (made-up readings, chosen on this device) ----------------------------

const DEMO_KEY = "ourbaby.owletDemo";
let demo: DemoKind | null | undefined;
const demoSubs = new Set<() => void>();

function currentDemo(): DemoKind | null {
  if (demo === undefined) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(DEMO_KEY);
    } catch {}
    demo = isDemoKind(saved) ? saved : null;
  }
  return demo;
}

/** "?demo=…" / "&demo=…" for the Owlet API while the demo is on. */
const demoParam = (sep: "?" | "&") => {
  const d = currentDemo();
  return d ? `${sep}demo=${d}` : "";
};

/** Turns the demo on (with a scenario) or off on this device, and asks again at once. */
export function setOwletDemo(next: DemoKind | null) {
  demo = next;
  try {
    if (next) localStorage.setItem(DEMO_KEY, next);
    else localStorage.removeItem(DEMO_KEY);
  } catch {}
  for (const s of demoSubs) s();
  set({ data: null });
  void (inflight ?? Promise.resolve()).then(() => refreshOwletLive());
}

/** The demo scenario shown on this device, or null (real data). */
export function useOwletDemo(): DemoKind | null {
  return useSyncExternalStore(
    (cb) => {
      demoSubs.add(cb);
      return () => demoSubs.delete(cb);
    },
    currentDemo,
    () => null,
  );
}

function set(next: Partial<LiveState>) {
  state = { ...state, ...next };
  for (const s of subs) s();
}

export function refreshOwletLive(): Promise<void> {
  if (inflight) return inflight;
  set({ loading: true });
  inflight = (async () => {
    try {
      const res = await fetch(`/api/owlet/live${demoParam("?")}`, { cache: "no-store" });
      if (res.status === 401) toLogin();
      if (!res.ok) throw new Error(String(res.status));
      set({ data: (await res.json()) as OwletLive, loading: false });
    } catch {
      set({ data: statusOnly("unreachable", Date.now(), "Our Baby's own server didn't answer."), loading: false });
    } finally {
      fetchedAt = Date.now();
      inflight = null;
    }
  })();
  return inflight;
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (subs.size === 0 || document.visibilityState !== "visible") return;
  const wait = Math.max(0, POLL_MS - (Date.now() - fetchedAt));
  timer = setTimeout(() => void refreshOwletLive().then(schedule), wait);
}

const onVisibility = () => schedule();

function subscribe(cb: () => void) {
  subs.add(cb);
  if (subs.size === 1) {
    document.addEventListener("visibilitychange", onVisibility);
    schedule();
  }
  return () => {
    subs.delete(cb);
    if (subs.size === 0) {
      document.removeEventListener("visibilitychange", onVisibility);
      if (timer) clearTimeout(timer);
      timer = null;
    }
  };
}

/** Live Owlet snapshot; polls while mounted and visible. data is null until the first answer. */
export function useOwletLive(): LiveState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER,
  );
}

async function getJson<T>(url: string, fallback: (detail: string) => T): Promise<T> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (res.status === 401) toLogin();
    if (!res.ok) return fallback(`Our Baby's server answered HTTP ${res.status}.`);
    return (await res.json()) as T;
  } catch {
    return fallback("Our Baby's own server didn't answer.");
  }
}

const range = (from: number, to: number) =>
  `from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}`;

export function fetchOwletVitals(from: number, to: number): Promise<OwletVitals> {
  return getJson(`/api/owlet/vitals?${range(from, to)}${demoParam("&")}`, (detail) => ({
    status: "unreachable",
    detail,
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    coverage: 0,
    heartRate: null,
    spo2: null,
    heartRateUnit: "bpm",
    heartRateSeries: [],
    spo2Series: [],
  }));
}

export function fetchOwletSleep(from: number, to: number): Promise<OwletSleep> {
  return getJson(`/api/owlet/sleep?${range(from, to)}${demoParam("&")}`, (detail) => ({
    status: "unreachable",
    detail,
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    periods: [],
    available: false,
  }));
}
