"use client";

// One shared 1-second ticker. Components subscribe with the precision they need,
// so minute-level UI re-renders once a minute, not every second.

import { useSyncExternalStore } from "react";
import { MIN } from "./time";

let now = 0;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function tick() {
  now = Date.now();
  for (const s of subs) s();
}

function subscribe(cb: () => void) {
  subs.add(cb);
  if (timer === null) {
    timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
  }
  return () => {
    subs.delete(cb);
    if (subs.size === 0 && timer !== null) {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      timer = null;
    }
  };
}

function getNow() {
  if (now === 0) now = Date.now();
  return now;
}
const getMinute = () => Math.floor(getNow() / MIN) * MIN;
const getServer = () => 0;

/** Current time in ms. Returns 0 on the server; only use under the hydrated gate. */
export function useNow(precision: "second" | "minute" = "minute"): number {
  return useSyncExternalStore(subscribe, precision === "second" ? getNow : getMinute, getServer);
}

/** Fresh timestamp for event handlers (not during render). */
export const nowMs = () => Date.now();

/** The current whole minute, for entries logged "now" from a handler. */
export const nowMinute = () => Math.floor(Date.now() / MIN) * MIN;
