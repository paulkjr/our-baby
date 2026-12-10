"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui/cx";
import { useOwletLive } from "@/lib/owlet/client";
import { STATUS_TONE } from "@/lib/owlet/status";

const TABS = [
  { href: "/sleep", label: "Overview" },
  { href: "/sleep/live", label: "Live" },
  { href: "/sleep/analytics", label: "Analytics" },
  { href: "/sleep/history", label: "History" },
] as const;

/** Sections of the Sleep page. The Live tab carries the sock's connection dot. */
export function SleepTabs() {
  const pathname = usePathname();
  const { data } = useOwletLive();
  const tone = data ? STATUS_TONE[data.status] : null;
  return (
    <nav aria-label="Sleep sections" className="mt-4">
      <ul className="grid grid-cols-4 gap-1 rounded-[14px] bg-sunk p-1">
        {TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <li key={t.href} className="min-w-0">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "press flex h-10 items-center justify-center gap-1.5 rounded-[11px] px-1 text-caption font-bold",
                  active
                    ? "bg-surface text-ink shadow-[0_1px_3px_rgb(64_88_58/0.16)] night:bg-raised night:shadow-none night:ring-1 night:ring-line"
                    : "text-muted hover:text-ink",
                )}
              >
                {t.href === "/sleep/live" && tone && (
                  <span
                    aria-hidden
                    className={cx("size-1.5 shrink-0 rounded-full", tone === "live" ? "bg-success" : tone === "attention" ? "bg-warning" : "bg-divider")}
                  />
                )}
                <span className="truncate">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
