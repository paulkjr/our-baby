import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "./cx";

export type Tone = "feed" | "sleep" | "diaper" | "care";

export const toneIcon: Record<Tone, string> = {
  feed: "bg-feed-tint text-feed",
  sleep: "bg-sleep-tint text-sleep",
  diaper: "bg-diaper-tint text-diaper",
  care: "bg-care-tint text-care",
};

export function IconBadge({ tone, children, size = "md" }: { tone: Tone; children: ReactNode; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cx(
        "grid shrink-0 place-items-center rounded-full",
        toneIcon[tone],
        size === "sm" ? "size-8" : size === "lg" ? "size-14" : "size-10",
      )}
    >
      {children}
    </span>
  );
}

export function StatTile({
  label,
  value,
  sub,
  icon,
  tone,
  href,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        {icon && tone && <IconBadge tone={tone} size="sm">{icon}</IconBadge>}
        {href && !icon && <ChevronRight className="size-4 text-muted" />}
      </div>
      <div className="font-display mt-2 text-display leading-none text-ink">{value}</div>
      {sub && <div className="mt-1.5 text-caption text-muted">{sub}</div>}
    </>
  );
  const cls = cx(
    "block rounded-card bg-surface p-4 shadow-card ring-1 ring-line/50 night:ring-line",
    href && "press hover:ring-line",
    className,
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
