"use client";

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { MoonIcon, NapIcon } from "@/components/art/icons";
import { IconBadge } from "@/components/ui/StatTile";
import { Duration } from "@/components/ui/Value";
import { endOf } from "@/lib/events";
import { useUnits } from "@/lib/store";
import { formatDuration, ms, weekdayShort } from "@/lib/time";
import type { SleepEvent } from "@/lib/types";
import { SourceBadge, useSessionSheet } from "./SessionSheet";

/** One recorded sleep; opens its detail. dayStart marks sleeps that began the day before. */
export function SessionRow({ e, now, dayStart, highlight }: { e: SleepEvent; now: number; dayStart?: number; highlight?: string }) {
  const u = useUnits();
  const sheet = useSessionSheet();
  const start = ms(e.startAt);
  const end = endOf(e, now);
  const running = e.endAt === null;
  const title = e.detail.kind === "night" ? "Night sleep" : "Nap";
  const fromBefore = dayStart !== undefined && start < dayStart;
  const range = `${fromBefore ? `${weekdayShort(start)} ` : ""}${u.time(start)} – ${running ? "now" : u.time(end)}`;
  const m = e.monitoring;
  return (
    <li>
      <button
        type="button"
        onClick={() => sheet.open(e.id)}
        aria-label={`${title}, ${range}, ${formatDuration(end - start)}, ${e.source}. Open details`}
        className="press flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunk/70 focus-visible:outline-offset-[-3px]"
      >
        <IconBadge tone="sleep">{e.detail.kind === "night" ? <MoonIcon className="size-5" /> : <NapIcon className="size-5" />}</IconBadge>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-callout font-extrabold text-ink">
            {title}
            <SourceBadge source={e.source} />
            {highlight && (
              <span className="inline-flex h-5 items-center rounded-full bg-care-tint px-2 text-micro font-extrabold text-primary">{highlight}</span>
            )}
            {running && (
              <span className="inline-flex items-center gap-1 rounded-full bg-care-tint px-2 py-px text-micro font-extrabold text-primary">
                <span className="pulse-dot size-1.5 rounded-full bg-primary text-primary" />
                Now
              </span>
            )}
          </span>
          <span className="block truncate text-caption text-muted tabular">
            {range}
            {e.note && <span className="italic"> · {e.note}</span>}
          </span>
          {m && (m.heartRate || m.spo2) && (
            <span className="block truncate text-micro font-bold text-sleep tabular">
              Owlet{m.heartRate && ` · HR avg ${Math.round(m.heartRate.avg)}`}
              {m.spo2 && ` · SpO₂ avg ${Math.round(m.spo2.avg)}%`}
            </span>
          )}
        </span>
        <span className="shrink-0 text-callout font-extrabold text-ink">
          <Duration ms={end - start} />
        </span>
        <ChevronRight className="-mr-1 size-4 shrink-0 text-muted/70" aria-hidden />
      </button>
    </li>
  );
}

export function SessionList({
  sessions,
  now,
  dayStart,
  empty,
  highlightId,
  highlightLabel,
}: {
  sessions: SleepEvent[];
  now: number;
  dayStart?: number;
  empty?: ReactNode;
  highlightId?: string | null;
  highlightLabel?: string;
}) {
  if (sessions.length === 0) return <>{empty}</>;
  return (
    <ul className="divide-y divide-line/60 overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-line/50 night:ring-line">
      {sessions.map((e) => (
        <SessionRow key={e.id} e={e} now={now} dayStart={dayStart} highlight={e.id === highlightId ? highlightLabel : undefined} />
      ))}
    </ul>
  );
}
