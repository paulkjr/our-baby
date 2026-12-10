"use client";

import { BookOpen, CalendarDays, House, Milk, Moon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import { DiaperIcon } from "@/components/art/icons";
import { cx } from "@/components/ui/cx";

type IconType = ComponentType<SVGProps<SVGSVGElement> & { strokeWidth?: number | string }>;

export const NAV: { href: string; label: string; icon: IconType }[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/journal", label: "Journal", icon: BookOpen },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/sleep", label: "Sleep", icon: Moon },
  { href: "/feeding", label: "Feeding", icon: Milk },
  { href: "/diaper", label: "Diaper", icon: DiaperIcon },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-surface/88 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 lg:hidden"
    >
      <ul className="mx-auto grid max-w-[600px] grid-cols-6 px-1">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className="press flex h-[62px] flex-col items-center justify-center gap-0.5 rounded-[14px]"
              >
                <span
                  className={cx(
                    "grid h-8 w-[52px] place-items-center rounded-full transition-colors duration-200",
                    active ? "bg-care-tint text-primary" : "text-muted",
                  )}
                >
                  <Icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.9} />
                </span>
                <span className={cx("text-micro font-extrabold", active ? "text-ink" : "text-muted")}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideNav() {
  const pathname = usePathname();
  return (
    <ul className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "press flex h-12 items-center gap-3 rounded-btn px-3.5 text-callout font-bold",
                active ? "bg-care-tint text-ink" : "text-muted hover:bg-sunk hover:text-ink",
              )}
            >
              <Icon className={cx("size-[22px]", active && "text-primary")} strokeWidth={active ? 2.2 : 1.9} />
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
