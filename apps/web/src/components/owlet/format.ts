import { formatDuration, HOUR, MIN } from "@/lib/time";
import type { OwletReading } from "@/lib/owlet/types";

/** "--" for anything unknown; never a guess. */
export const DASH = "--";

export function num(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH;
  return v.toFixed(digits);
}

/** "light_sleep" -> "Light sleep" (values are shown as the integration reports them). */
export function humanizeState(s: string | null): string {
  if (!s) return DASH;
  const t = s.replace(/_/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Battery time left, only when Home Assistant says which unit it is in. */
export function remainingText(r: OwletReading): string | null {
  if (r.value === null) return null;
  const u = (r.unit ?? "").toLowerCase();
  if (u === "min" || u === "minutes" || u === "m") return `${formatDuration(r.value * MIN)} left`;
  if (u === "h" || u === "hours" || u === "hr") return `${formatDuration(r.value * HOUR)} left`;
  return null;
}
