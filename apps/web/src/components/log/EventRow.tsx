"use client";

import { ChevronRight, Ruler } from "lucide-react";
import { cx } from "@/components/ui/cx";
import { IconBadge } from "@/components/ui/StatTile";
import { CONTENT_LABEL, eventDetail, eventTitle } from "@/lib/events";
import { useData, useUnits } from "@/lib/store";
import { ms } from "@/lib/time";
import type { BabyEvent, Parent } from "@/lib/types";
import { useLog } from "./context";
import { EventIcon, eventTone } from "./visual";

export function ParentTag({ parent }: { parent?: Parent }) {
  if (!parent) return null;
  return (
    <span className="inline-flex items-center gap-1 text-micro font-bold text-muted">
      <span className={cx("size-2 rounded-full", parent.tone === "forest" ? "bg-primary" : "bg-warm")} aria-hidden />
      {parent.name}
    </span>
  );
}

export function EventRow({ e, now, compact = false }: { e: BabyEvent; now: number; compact?: boolean }) {
  const log = useLog();
  const u = useUnits();
  const { parents } = useData();
  const by = parents.find((p) => p.id === e.createdBy);
  const running = e.endAt === null && (e.type === "sleep" || e.type === "breastfeed");
  const title = eventTitle(e);
  const detail = eventDetail(e, now, u);
  const time = u.time(ms(e.startAt));

  return (
    // The row is one big edit button laid over the content; the bottle amount is
    // a separate button on top of it (buttons cannot nest), opening the ruler.
    <li className="relative">
      <button
        type="button"
        onClick={() => log.edit(e.id)}
        aria-label={`${title}, ${detail}, ${time}${by ? `, logged by ${by.name}` : ""}. Edit`}
        className="press absolute inset-0 w-full hover:bg-sunk/70 focus-visible:outline-offset-[-3px]"
      />
      <div className={cx("pointer-events-none relative flex items-center gap-3", compact ? "px-4 py-2.5" : "px-4 py-3")}>
        <IconBadge tone={eventTone(e)}>
          <EventIcon e={e} />
        </IconBadge>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-callout font-extrabold text-ink">
            {title}
            {e.type === "bottle" && (
              <button
                type="button"
                onClick={() => log.amount(e.id)}
                aria-label={`Change amount, ${u.volume(e.detail.amountMl)}`}
                className="press pointer-events-auto relative z-10 inline-flex h-7 items-center gap-1 rounded-full bg-feed-tint px-2.5 text-caption font-extrabold text-ink tabular ring-1 ring-feed/30 before:absolute before:-inset-x-1 before:-inset-y-2 hover:ring-feed/70"
              >
                {u.volume(e.detail.amountMl)}
                <Ruler className="size-3.5 text-feed" strokeWidth={2.5} aria-hidden />
              </button>
            )}
            {running && (
              <span className="inline-flex items-center gap-1 rounded-full bg-care-tint px-2 py-px text-micro font-extrabold text-primary">
                <span className="pulse-dot size-1.5 rounded-full bg-primary text-primary" />
                Now
              </span>
            )}
          </span>
          <span className="block truncate text-caption text-muted">
            {e.type === "bottle" ? CONTENT_LABEL[e.detail.content] : detail}
            {e.note && <span className="italic"> · {e.note}</span>}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="text-caption font-bold text-ink tabular">{time}</span>
          <ParentTag parent={by} />
        </span>
        <ChevronRight className="-mr-1 size-4 shrink-0 text-muted/70" />
      </div>
    </li>
  );
}

export function EventList({ events, now, empty }: { events: BabyEvent[]; now: number; empty?: React.ReactNode }) {
  if (events.length === 0) return <>{empty}</>;
  return (
    <ul className="divide-y divide-line/60 overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-line/50 night:ring-line">
      {events.map((e) => (
        <EventRow key={e.id} e={e} now={now} />
      ))}
    </ul>
  );
}
