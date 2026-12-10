"use client";

import { Moon, Sun } from "lucide-react";
import { useNow } from "@/lib/clock";
import { actions, useData } from "@/lib/store";
import { isNightHour } from "./AppShell";

/** One-tap Light ↔ Night switch for the 3 a.m. feed. Auto is set on the Settings page. */
export function ThemeToggle() {
  const { theme } = useData();
  const now = useNow("minute");
  const night = theme === "night" || (theme === "auto" && isNightHour(new Date(now).getHours()));
  return (
    <button
      type="button"
      onClick={() => actions.setTheme(night ? "light" : "night")}
      aria-label={night ? "Switch to light theme" : "Switch to night theme"}
      className="press grid size-11 place-items-center rounded-full bg-surface text-ink shadow-card ring-1 ring-line/60 hover:bg-sunk night:ring-line"
    >
      {night ? <Sun className="size-5" strokeWidth={2} /> : <Moon className="size-5" strokeWidth={2} />}
    </button>
  );
}
