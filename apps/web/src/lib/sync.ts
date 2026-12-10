"use client";

// Keeps this phone and the shared log in step: sends unsent changes, and asks for
// other people's every few seconds while the app is on screen (right away when it
// comes back to the front, or the connection returns). Without a connection the
// changes simply wait in the outbox (lib/store.ts).

import { useSyncExternalStore } from "react";
import { api } from "@/lib/auth/client";
import type { Delta, Pending, Result } from "./log-sync";
import { onLocalChange, pendingCount, receive, syncSnapshot } from "./store";

const EVERY_MS = 5000;

let started = false;
let inflight = false;
let again = false;
let soon: ReturnType<typeof setTimeout> | null = null;
/** null until the first try; false while Our Baby's server can't be reached. */
let reachable: boolean | null = null;
const listeners = new Set<() => void>();

function setReachable(v: boolean) {
  if (reachable === v) return;
  reachable = v;
  for (const l of listeners) l();
}

const wire = (p: Pending) => (p.kind === "baby" ? { kind: p.kind, data: p.data } : { kind: p.kind, data: p.data, base: p.base });

/** One round: send what's waiting (or just ask what's new). */
export async function syncNow(): Promise<void> {
  if (inflight) {
    again = true;
    return;
  }
  const snap = syncSnapshot();
  if (!snap) return;
  inflight = true;
  const before = pendingCount();
  let ok = false;
  try {
    if (snap.sent.length) {
      const r = await api<{ results: Result[]; delta: Delta }>("/api/log/sync", {
        method: "POST",
        body: { since: snap.seq, epoch: snap.epoch, changes: snap.sent.map(wire) },
      });
      if (r.ok) receive(snap.user, snap.sent, r.data.results, r.data.delta);
      ok = r.ok;
    } else {
      const r = await api<Delta>(`/api/log?since=${snap.seq}&epoch=${encodeURIComponent(snap.epoch ?? "")}`);
      if (r.ok) receive(snap.user, [], [], r.data);
      ok = r.ok;
    }
  } finally {
    inflight = false;
    setReachable(ok);
  }
  // More to send (a long offline backlog, or changes made meanwhile): go again now,
  // as long as the last round got somewhere.
  if (again || (ok && pendingCount() > 0 && pendingCount() < before)) {
    again = false;
    syncSoon();
  }
}

/** A sync shortly (several quick taps become one request). */
export function syncSoon(delay = 250) {
  if (soon) clearTimeout(soon);
  soon = setTimeout(() => {
    soon = null;
    void syncNow();
  }, delay);
}

/** Starts keeping in step (once; after the signed-in person is known). */
export function startSync() {
  if (started) {
    syncSoon(0);
    return;
  }
  started = true;
  onLocalChange(() => syncSoon());
  const front = () => document.visibilityState === "visible";
  setInterval(() => {
    if (front() || pendingCount() > 0) void syncNow();
  }, EVERY_MS);
  document.addEventListener("visibilitychange", () => front() && syncSoon(0));
  window.addEventListener("online", () => syncSoon(0));
  window.addEventListener("focus", () => syncSoon(0));
  syncSoon(0);
}

/** false while Our Baby's server can't be reached (null before the first try). */
export function useReachable(): boolean | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => reachable,
    () => null,
  );
}
