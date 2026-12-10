"use client";

import { CalendarDays, ChevronLeft, ChevronRight, History } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLog } from "@/components/log/context";
import { PageHeader } from "@/components/shell/PageHeader";
import { DayStrip, SleepLegend } from "@/components/sleep/DayStrip";
import { OwletDetected } from "@/components/sleep/OwletDetected";
import { SessionList } from "@/components/sleep/SessionList";
import { SleepTabs } from "@/components/sleep/SleepTabs";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { cx } from "@/components/ui/cx";
import { EmptyState } from "@/components/ui/EmptyState";
import { useNow } from "@/lib/clock";
import { dayTimeline, sleepsOverlapping } from "@/lib/sleep-analytics";
import { dayStats } from "@/lib/stats";
import { useData } from "@/lib/store";
import {
  addDays,
  dayKey,
  formatDayLabel,
  formatDuration,
  formatLongDate,
  ms,
  parseDayKey,
  startOfDay,
  startOfWeek,
  weekdayInitial,
} from "@/lib/time";

export type HistoryFilter = "all" | "night" | "nap" | "longest";

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "night", label: "Night" },
  { value: "nap", label: "Naps" },
  { value: "longest", label: "Longest" },
];

/** A day total: nothing logged reads "0m", not "<1m". */
const total = (v: number) => (v === 0 ? "0m" : formatDuration(v));

const isFilter = (v: string | null): v is HistoryFilter => v === "all" || v === "night" || v === "nap" || v === "longest";

/** The week around the chosen day, with a dot on days that have sleep logged. */
function WeekStrip({ day, today, now, onPick }: { day: number; today: number; now: number; onPick: (d: number) => void }) {
  const { events } = useData();
  const start = startOfWeek(day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <ul className="mt-3 grid grid-cols-7 gap-1" aria-label="Days this week">
      {days.map((d) => {
        const future = d > today;
        const selected = d === day;
        const logged = !future && sleepsOverlapping(events, d, addDays(d, 1), now).length > 0;
        return (
          <li key={d}>
            <button
              type="button"
              disabled={future}
              onClick={() => onPick(d)}
              aria-pressed={selected}
              aria-label={`${formatLongDate(d)}${logged ? ", sleep logged" : ""}`}
              className={cx(
                "press flex h-16 w-full flex-col items-center justify-center gap-0.5 rounded-[14px] disabled:opacity-35",
                selected
                  ? "bg-ink text-bg night:bg-primary night:text-on-primary"
                  : "text-ink hover:bg-sunk",
              )}
            >
              <span className={cx("text-micro font-bold", selected ? "opacity-80" : "text-muted")}>{weekdayInitial(d)}</span>
              <span className={cx("text-callout font-extrabold tabular", d === today && !selected && "text-primary")}>
                {new Date(d).getDate()}
              </span>
              <span
                aria-hidden
                className={cx("size-1.5 rounded-full", logged ? (selected ? "bg-current" : "bg-sleep") : "bg-transparent")}
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function SleepHistoryScreen({
  day,
  filter,
  onChange,
}: {
  day: number | null;
  filter: HistoryFilter;
  onChange: (day: number | null, filter: HistoryFilter) => void;
}) {
  const { events } = useData();
  const log = useLog();
  const now = useNow("minute");
  const today = startOfDay(now);
  // No ?day means "today", which stays today past midnight.
  const shown = day !== null && day <= today ? day : today;
  const oldest = startOfDay(events.reduce((min, e) => Math.min(min, ms(e.startAt)), now));
  const pick = (d: number) => onChange(d >= today ? null : d, filter);

  const st = dayStats(events, shown, now);
  const all = sleepsOverlapping(events, shown, addDays(shown, 1), now);
  const list =
    filter === "night"
      ? all.filter((e) => e.detail.kind === "night")
      : filter === "nap"
        ? all.filter((e) => e.detail.kind === "nap")
        : filter === "longest"
          ? all.filter((e) => e.id === st.longestSleepId)
          : all;

  const emptyText =
    all.length === 0
      ? "Nothing was logged on this day."
      : filter === "night"
        ? "No night sleep on this day."
        : filter === "nap"
          ? "No naps on this day."
          : "No sleep to compare on this day.";

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now)} title="Sleep" below={<SleepTabs />} />

      <div className="flex items-center gap-2">
        <Button variant="secondary" size="icon" aria-label="Previous day" disabled={shown <= oldest} onClick={() => pick(addDays(shown, -1))}>
          <ChevronLeft className="size-5" />
        </Button>
        <div className="min-w-0 flex-1 text-center" aria-live="polite">
          <p className="font-display text-title text-ink">{formatDayLabel(shown, today)}</p>
          <p className="text-caption text-muted">{formatLongDate(shown)}</p>
        </div>
        <Button variant="secondary" size="icon" aria-label="Next day" disabled={shown >= today} onClick={() => pick(addDays(shown, 1))}>
          <ChevronRight className="size-5" />
        </Button>
        <span className="relative">
          <span aria-hidden className={buttonClass({ variant: "secondary", size: "icon" })}>
            <CalendarDays className="size-5" />
          </span>
          {/* The native date picker sits on top of the button, so a tap opens it on every device. */}
          <input
            type="date"
            aria-label="Pick a date"
            value={dayKey(shown)}
            min={dayKey(oldest)}
            max={dayKey(today)}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.();
              } catch {
                /* the browser opens its own picker */
              }
            }}
            onChange={(e) => {
              const d = parseDayKey(e.target.value);
              if (d !== null) pick(Math.min(Math.max(d, oldest), today));
            }}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </span>
      </div>

      <WeekStrip day={shown} today={today} now={now} onPick={pick} />

      <div className="mt-4 grid grid-cols-3 divide-x divide-line/70 rounded-card bg-surface py-3 text-center shadow-card ring-1 ring-line/50 night:ring-line">
        <div>
          <p className="font-display text-title text-ink tabular">{total(st.sleepMs)}</p>
          <p className="text-caption text-muted">total</p>
        </div>
        <div>
          <p className="font-display text-title text-ink tabular">{total(st.nightMs)}</p>
          <p className="text-caption text-muted">night</p>
        </div>
        <div>
          <p className="font-display text-title text-ink tabular">{total(st.napMs)}</p>
          <p className="text-caption text-muted">
            {st.naps} {st.naps === 1 ? "nap" : "naps"}
          </p>
        </div>
      </div>

      {all.length > 0 && (
        <Card className="mt-4 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-display text-headline text-ink">24 hours</h2>
            <SleepLegend />
          </div>
          <DayStrip dayStart={shown} segments={dayTimeline(events, shown, now)} now={now} height="h-10" label={`Sleep on ${formatLongDate(shown)}`} />
        </Card>
      )}

      <div className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:px-0" role="group" aria-label="Filter sleeps">
        {FILTERS.map((f) => (
          <Chip key={f.value} selected={filter === f.value} onClick={() => onChange(day, f.value)}>
            {f.label}
          </Chip>
        ))}
      </div>

      <div className="mt-4">
        <SessionList
          sessions={list}
          now={now}
          dayStart={shown}
          highlightId={filter === "longest" ? null : st.longestSleepId}
          highlightLabel="Longest"
          empty={
            <EmptyState
              title={all.length === 0 ? "No sleep logged" : "Nothing matches"}
              action={
                all.length === 0 && (
                  <Button variant="secondary" icon={<History className="size-5" />} onClick={() => log.open("sleep", { mode: "past" })}>
                    Add a past sleep
                  </Button>
                )
              }
            >
              {emptyText}
            </EmptyState>
          }
        />
        {list.length > 0 && (
          <p className="mt-3 text-center text-micro text-muted">
            {list.length} {list.length === 1 ? "sleep" : "sleeps"} · tap one for details. Sleeps across midnight count only their part inside this day.
          </p>
        )}
      </div>

      <OwletDetected day={shown} now={now} />
    </>
  );
}

/** Reads ?day=YYYY-MM-DD&filter= and keeps the address in step with the screen. */
export function SleepHistoryRoute() {
  const q = useSearchParams();
  const router = useRouter();
  const f = q.get("filter");
  const onChange = (day: number | null, filter: HistoryFilter) => {
    const p = new URLSearchParams();
    if (day !== null) p.set("day", dayKey(day));
    if (filter !== "all") p.set("filter", filter);
    const s = p.toString();
    router.replace(`/sleep/history${s ? `?${s}` : ""}`, { scroll: false });
  };
  return <SleepHistoryScreen day={parseDayKey(q.get("day"))} filter={isFilter(f) ? f : "all"} onChange={onChange} />;
}
