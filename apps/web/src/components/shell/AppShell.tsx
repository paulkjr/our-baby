"use client";

import { Settings2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { BabyDino, LeafSprig } from "@/components/art/BabyDino";
import { SessionProvider } from "@/components/auth/SessionProvider";
import { BabyAvatar } from "@/components/family/Photos";
import { LogSheetProvider } from "@/components/log/LogSheets";
import { SessionSheetProvider } from "@/components/sleep/SessionSheet";
import { useToast } from "@/components/ui/Toast";
import { cx } from "@/components/ui/cx";
import { useNow } from "@/lib/clock";
import { onNotice, useAppState, useTheme } from "@/lib/store";
import { formatAge, ms } from "@/lib/time";
import type { AppState, ThemePref } from "@/lib/types";
import { SideNav, TabBar } from "./nav";

const THEME_COLOR = { light: "#F5F0E4", night: "#141A13" } as const;

export function isNightHour(hour: number) {
  return hour >= 20 || hour < 7;
}

/** Applies the theme preference to <html>. "Auto" follows the clock (night 20:00–07:00). */
function ThemeController({ pref }: { pref: ThemePref }) {
  const now = useNow("minute");
  const night = pref === "night" || (pref === "auto" && isNightHour(new Date(now).getHours()));
  useEffect(() => {
    const theme = night ? "night" : "light";
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
  }, [night]);
  return null;
}

/** What the server didn't take (someone else's newer edit, a viewer's change), as a toast. */
function SyncNotices() {
  const toast = useToast();
  useEffect(() => onNotice((message) => toast({ message })), [toast]);
  return null;
}

function Sidebar({ state }: { state: AppState }) {
  const now = useNow("minute");
  const pathname = usePathname();
  const parent = state.parents.find((p) => p.id === state.currentParentId);
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[280px] flex-col border-r border-line/70 bg-surface/60 px-5 py-7 lg:flex">
      <Link href="/" className="mb-8 flex items-center gap-2.5 px-1.5">
        <BabyDino size={40} />
        <span className="font-display text-title text-ink">Our Baby</span>
      </Link>
      <SideNav />
      <div className="mt-auto flex flex-col gap-3">
        <LeafSprig className="mx-auto h-6 w-14 text-secondary" />
        <Link
          href="/more"
          aria-current={pathname === "/more" ? "page" : undefined}
          className={cx(
            "press flex items-center gap-3 rounded-card p-3 ring-1 ring-line/70",
            pathname === "/more" ? "bg-care-tint" : "bg-surface hover:bg-sunk",
          )}
        >
          <BabyAvatar size={44} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-callout font-extrabold text-ink">{state.baby.name}</span>
            <span className="block truncate text-caption text-muted">{formatAge(ms(state.baby.birthAt), now)}</span>
            <span className="block truncate text-micro font-bold text-muted">Logging as {parent?.name}</span>
          </span>
          <Settings2 className="size-5 text-muted" />
        </Link>
      </div>
    </aside>
  );
}

/**
 * The shell always renders {children} (Next validates every segment for instant
 * navigation). The log comes from this phone's saved copy and the server, so each
 * page gates its own content with <ClientData> and the server/prerender shows a
 * skeleton instead.
 */
/** Pages that stand on their own, without the side bar and tab bar (signing in, accepting an invite). */
const BARE = ["/login", "/invite"];

export function AppShell({ children }: { children: ReactNode }) {
  const state = useAppState();
  const theme = useTheme();
  const pathname = usePathname();
  // The calendar is a window that fills the screen (calendar.css sizes it), so its page keeps
  // only room for the tab bar below and doesn't scroll.
  const fill = pathname === "/calendar";
  if (BARE.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return <>{children}</>;
  return (
    <SessionProvider>
      <LogSheetProvider>
        <SessionSheetProvider>
          {theme && <ThemeController pref={theme} />}
          <SyncNotices />
          {state ? (
            <Sidebar state={state} />
          ) : (
            <aside className="fixed inset-y-0 left-0 hidden w-[280px] border-r border-line/70 bg-surface/60 lg:block" aria-hidden />
          )}
          <div className="lg:pl-[280px]">
            <main
              id="main"
              className={cx(
                "mx-auto w-full max-w-[600px] px-5 pt-[max(16px,env(safe-area-inset-top))] lg:max-w-[980px] lg:px-10 lg:pt-10",
                fill ? "pb-[calc(75px+env(safe-area-inset-bottom))] lg:pb-6" : "pb-[calc(120px+env(safe-area-inset-bottom))] lg:pb-16",
              )}
            >
              {children}
            </main>
          </div>
          <TabBar />
        </SessionSheetProvider>
      </LogSheetProvider>
    </SessionProvider>
  );
}
