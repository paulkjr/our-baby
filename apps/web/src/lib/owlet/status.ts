// Words and tones for the Owlet connection status. No status ever uses an alarm
// colour: Our Baby shows what the sock reports, the Owlet app stays the alarm path.

import type { OwletStatus } from "./types";

export const STATUS_LABEL: Record<OwletStatus, string> = {
  live: "Live",
  alert: "Check Owlet app",
  stale: "No fresh readings",
  charging: "Charging",
  "not-worn": "Not worn",
  "base-off": "Base off",
  offline: "Offline",
  "not-found": "No sock found",
  unreachable: "Can't reach Home Assistant",
  "not-configured": "Not connected",
  "token-rejected": "Token refused",
  blocked: "Access blocked",
};

/** live = green, attention = amber, idle = grey. */
export type StatusTone = "live" | "attention" | "idle";

export const STATUS_TONE: Record<OwletStatus, StatusTone> = {
  live: "live",
  alert: "attention",
  stale: "attention",
  charging: "idle",
  "not-worn": "idle",
  "base-off": "idle",
  offline: "idle",
  "not-found": "attention",
  unreachable: "attention",
  "not-configured": "idle",
  "token-rejected": "attention",
  blocked: "attention",
};

/** Statuses where the fix is on the parents' side (setup help is shown). */
export const NEEDS_SETUP: ReadonlySet<OwletStatus> = new Set(["not-configured", "token-rejected", "blocked", "not-found", "unreachable"]);
