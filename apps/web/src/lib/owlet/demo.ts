// The Owlet demo: made-up readings so the parents can see how the Owlet screens
// work before Home Assistant is connected. Switched on per device, from the app.
// Every answer built from it carries fixture + demo: the UI labels it on every
// screen, and nothing from it can be saved to the log.

export const DEMO_SCENARIOS = [
  { id: "live", label: "Asleep" },
  { id: "alert", label: "Low battery" },
  { id: "charging", label: "Charging" },
  { id: "not-worn", label: "Sock off" },
  { id: "offline", label: "Offline" },
] as const;

export type DemoKind = (typeof DEMO_SCENARIOS)[number]["id"];

export const isDemoKind = (v: unknown): v is DemoKind => DEMO_SCENARIOS.some((s) => s.id === v);

/** The scenario asked for in a request's ?demo=, or null. */
export function demoFromUrl(url: string): DemoKind | null {
  const v = new URL(url).searchParams.get("demo");
  return isDemoKind(v) ? v : null;
}
