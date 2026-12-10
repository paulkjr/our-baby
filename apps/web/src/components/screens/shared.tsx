"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BarChart, type ChartDatum, type ChartSeries } from "@/components/ui/BarChart";
import { Card } from "@/components/ui/Card";
import { dayStats, lastNDays, type DayStats } from "@/lib/stats";
import { formatDayLabel, weekdayShort } from "@/lib/time";
import type { BabyEvent } from "@/lib/types";

/** Chart axis / tooltip label for hours: "0", "8h", "11.7h". */
export const hoursLabel = (v: number) => (v === 0 ? "0" : `${Number.isInteger(v) ? v : v.toFixed(1)}h`);

/** Seven days of chart data, oldest first, today highlighted. */
export function weekData(
  events: BabyEvent[],
  now: number,
  today: number,
  pick: (s: DayStats) => Record<string, number>,
): ChartDatum[] {
  return lastNDays(7, today).map((day) => ({
    key: String(day),
    label: day === today ? "Today" : weekdayShort(day),
    fullLabel: formatDayLabel(day, today),
    values: pick(dayStats(events, day, now)),
    highlight: day === today,
  }));
}

export function ChartCard({
  title,
  note,
  series,
  data,
  format,
  tickStep,
  onSelect,
  reference,
  action,
}: {
  title: string;
  note?: ReactNode;
  series: ChartSeries[];
  data: ChartDatum[];
  format: (v: number) => string;
  tickStep: number;
  onSelect?: (d: ChartDatum) => void;
  reference?: { value: number; label: string };
  action?: ReactNode;
}) {
  return (
    <Card className="p-4 pt-4.5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-headline text-ink">{title}</h2>
          {note && <p className="text-caption text-muted">{note}</p>}
        </div>
        {action}
      </div>
      <BarChart title={title} series={series} data={data} format={format} tickStep={tickStep} onSelect={onSelect} reference={reference} />
    </Card>
  );
}

/**
 * A small stat. With href or onClick the whole tile is a link/button into the
 * history behind the number (a chevron marks it).
 */
export function MiniStat({
  label,
  value,
  sub,
  href,
  onClick,
  actionLabel,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  href?: string;
  onClick?: () => void;
  /** Accessible name for the link/button, e.g. "Night sleep today: 9h 40m. Show night sessions". */
  actionLabel?: string;
}) {
  const body = (
    <>
      <p className="eyebrow flex items-center justify-between gap-2">
        {label}
        {(href || onClick) && <ChevronRight className="-mr-1 size-4 shrink-0 text-muted/70" aria-hidden />}
      </p>
      <p className="font-display mt-1.5 text-title text-ink">{value}</p>
      {sub && <p className="mt-0.5 truncate text-caption text-muted">{sub}</p>}
    </>
  );
  const cls = "block w-full rounded-card bg-surface p-4 text-left shadow-card ring-1 ring-line/50 night:ring-line";
  if (href)
    return (
      <Link href={href} aria-label={actionLabel} className={`${cls} press hover:ring-line`}>
        {body}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} aria-label={actionLabel} className={`${cls} press hover:ring-line`}>
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}

export function Section({ title, id, children, action }: { title: string; id: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-7">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 id={id} className="font-display text-title text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
