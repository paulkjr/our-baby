"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useLog } from "@/components/log/context";
import { EventRow } from "@/components/log/EventRow";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button, buttonClass } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { useNow } from "@/lib/clock";
import { categoryOf } from "@/lib/events";
import { dayStats, eventsOnDay } from "@/lib/stats";
import { useData } from "@/lib/store";
import { addDays, DAY, formatDayLabel, formatDuration, formatLongDate, parseDayKey, startOfDay } from "@/lib/time";
import type { Category } from "@/lib/types";

type Filter = "all" | Category;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "feeding", label: "Feeding" },
  { value: "sleep", label: "Sleep" },
  { value: "diaper", label: "Diapers" },
];

const isFilter = (v: string | null): v is Filter => FILTERS.some((f) => f.value === v);

/** Reads ?day=YYYY-MM-DD&filter= so a chart or tile can open the journal on that day. */
export function JournalRoute() {
  const q = useSearchParams();
  const f = q.get("filter");
  return <JournalScreen key={q.toString()} initialDay={parseDayKey(q.get("day"))} initialFilter={isFilter(f) ? f : "all"} />;
}

export function JournalScreen({ initialDay = null, initialFilter = "all" }: { initialDay?: number | null; initialFilter?: Filter }) {
  const { events } = useData();
  const log = useLog();
  const now = useNow("minute");
  const today = startOfDay(now);
  // Offset from today rather than an absolute day, so "Today" stays today past midnight.
  const [offset, setOffset] = useState(() => (initialDay === null ? 0 : Math.max(0, Math.round((today - initialDay) / DAY))));
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const day = addDays(today, -offset);
  const oldest = events.reduce((min, e) => Math.min(min, Date.parse(e.startAt)), now);
  const canGoBack = day > startOfDay(oldest);

  const all = eventsOnDay(events, day);
  const list = filter === "all" ? all : all.filter((e) => categoryOf(e.type) === filter);
  const s = dayStats(events, day, now);

  return (
    <>
      <PageHeader
        eyebrow="Everything, in order"
        title="Journal"
        actions={
          <Link href="/calendar" aria-label="Open the calendar" className={buttonClass({ variant: "secondary", size: "icon" })}>
            <CalendarDays className="size-5" />
          </Link>
        }
      />

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="icon"
          aria-label="Previous day"
          disabled={!canGoBack}
          onClick={() => setOffset((o) => o + 1)}
        >
          <ChevronLeft className="size-5" />
        </Button>
        <div className="min-w-0 flex-1 text-center" aria-live="polite">
          <p className="font-display text-title text-ink">{formatDayLabel(day, today)}</p>
          <p className="text-caption text-muted">{formatLongDate(day)}</p>
        </div>
        <Button
          variant="secondary"
          size="icon"
          aria-label="Next day"
          disabled={offset === 0}
          onClick={() => setOffset((o) => Math.max(0, o - 1))}
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-3 divide-x divide-line/70 rounded-card bg-surface py-3 text-center shadow-card ring-1 ring-line/50 night:ring-line">
        <div>
          <p className="font-display text-title text-ink tabular">{s.feeds}</p>
          <p className="text-caption text-muted">{s.feeds === 1 ? "feed" : "feeds"}</p>
        </div>
        <div>
          <p className="font-display text-title text-ink tabular">{formatDuration(s.sleepMs)}</p>
          <p className="text-caption text-muted">sleep</p>
        </div>
        <div>
          <p className="font-display text-title text-ink tabular">{s.diapers}</p>
          <p className="text-caption text-muted">{s.diapers === 1 ? "diaper" : "diapers"}</p>
        </div>
      </div>

      <div className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:px-0" role="group" aria-label="Filter entries">
        {FILTERS.map((f) => (
          <Chip key={f.value} selected={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </Chip>
        ))}
      </div>

      <div className="mt-4">
        {list.length === 0 ? (
          <EmptyState
            title={filter === "all" ? "A quiet day so far" : "Nothing in this category"}
            action={
              offset === 0 && (
                <Button icon={<Plus className="size-5" />} onClick={() => log.open("chooser")}>
                  Add an entry
                </Button>
              )
            }
          >
            {filter === "all" ? "Entries you log will show up here, newest first." : "Try another filter or day."}
          </EmptyState>
        ) : (
          <ol className="divide-y divide-line/60 overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-line/50 night:ring-line">
            {list.map((e) => (
              <EventRow key={e.id} e={e} now={now} />
            ))}
          </ol>
        )}
        {list.length > 0 && (
          <p className="mt-3 text-center text-micro text-muted">
            {list.length} {list.length === 1 ? "entry" : "entries"} · tap one to edit or delete
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => log.open("chooser")}
        aria-label="Add an entry"
        className="press fixed right-5 bottom-[calc(86px+env(safe-area-inset-bottom))] z-20 grid size-14 place-items-center rounded-full bg-primary text-on-primary shadow-raised hover:bg-primary-hover lg:right-10 lg:bottom-10"
      >
        <Plus className="size-7" strokeWidth={2.25} />
      </button>
    </>
  );
}
