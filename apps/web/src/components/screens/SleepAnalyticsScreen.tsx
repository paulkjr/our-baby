"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { DayStrip, SleepLegend } from "@/components/sleep/DayStrip";
import { SessionList } from "@/components/sleep/SessionList";
import { useSessionSheet } from "@/components/sleep/SessionSheet";
import { SleepTabs } from "@/components/sleep/SleepTabs";
import type { ChartDatum } from "@/components/ui/BarChart";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Segmented } from "@/components/ui/Segmented";
import { Duration } from "@/components/ui/Value";
import { useNow } from "@/lib/clock";
import { dayTimeline, sleepsOverlapping, summarizePeriod, type PeriodSummary } from "@/lib/sleep-analytics";
import { useData } from "@/lib/store";
import {
  addDays,
  addMonths,
  dayKey,
  formatDayLabel,
  formatDuration,
  formatLongDate,
  HOUR,
  parseDayKey,
  startOfDay,
  startOfMonth,
  startOfWeek,
  weekdayShort,
} from "@/lib/time";
import { ChartCard, hoursLabel, MiniStat, Section } from "./shared";

type View = "day" | "week" | "month";

const SERIES = [
  { key: "night", label: "Night", color: "var(--chart-night)" },
  { key: "naps", label: "Naps", color: "var(--chart-nap)" },
];

const fmtMonth = (t: number) => new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(t);
const fmtShort = (t: number) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(t);

function periodOf(view: View, anchor: number): { start: number; end: number } {
  if (view === "day") return { start: anchor, end: addDays(anchor, 1) };
  if (view === "week") {
    const start = startOfWeek(anchor);
    return { start, end: addDays(start, 7) };
  }
  const start = startOfMonth(anchor);
  return { start, end: addMonths(start, 1) };
}

function shift(view: View, anchor: number, dir: 1 | -1): number {
  if (view === "day") return addDays(anchor, dir);
  if (view === "week") return addDays(startOfWeek(anchor), 7 * dir);
  return addMonths(startOfMonth(anchor), dir);
}

function titleOf(view: View, start: number, end: number, today: number): string {
  if (view === "day") return formatDayLabel(start, today) === "Today" ? `Today, ${fmtShort(start)}` : formatLongDate(start);
  if (view === "week") {
    const label = `${fmtShort(start)} – ${fmtShort(addDays(end, -1))}`;
    return start === startOfWeek(today) ? `This week · ${label}` : label;
  }
  return fmtMonth(start);
}

/** "+25m vs last week" / "−1h 5m vs last month" (only when both periods have data). */
function Delta({ now: cur, prev, what }: { now: number | null; prev: number | null; what: string }) {
  if (cur === null || prev === null) return <>nothing earlier to compare</>;
  const d = cur - prev;
  if (Math.abs(d) < 60_000) return <>same as {what}</>;
  return (
    <>
      {d > 0 ? "+" : "−"}
      {formatDuration(Math.abs(d))} vs {what}
    </>
  );
}

function PeriodTiles({ sum, prev, view, history }: { sum: PeriodSummary; prev: PeriodSummary; view: View; history: (filter?: string) => string }) {
  const sheet = useSessionSheet();
  const what = view === "week" ? "last week" : "last month";
  const longest = sum.longest;
  const dash = <span className="text-muted">--</span>;
  const dur = (v: number | null) => (v === null ? dash : <Duration ms={v} />);
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <MiniStat
        label="Average a day"
        value={dur(sum.avgPerDayMs)}
        sub={sum.includesToday ? "today so far" : <Delta now={sum.avgPerDayMs} prev={prev.avgPerDayMs} what={what} />}
      />
      <MiniStat
        label="Longest stretch"
        value={longest ? <Duration ms={longest.ms} /> : dash}
        sub="single sleep"
        onClick={longest ? () => sheet.open(longest.id) : undefined}
        actionLabel={longest ? `Longest stretch ${formatDuration(longest.ms)}. Open that sleep` : undefined}
      />
      <MiniStat
        label="Night · avg"
        value={dur(sum.avgNightMs)}
        sub="a day"
        href={history("night")}
        actionLabel="Night sleep: show night sessions"
      />
      <MiniStat
        label="Naps · avg"
        value={dur(sum.avgNapMs)}
        sub={sum.napsPerDay === null ? "a day" : `${sum.napsPerDay.toFixed(1)} naps a day`}
        href={history("nap")}
        actionLabel="Naps: show naps"
      />
      <MiniStat label="Sleeps started" value={<span className="tabular">{sum.sessions}</span>} sub={`${sum.naps} ${sum.naps === 1 ? "nap" : "naps"}`} />
      <MiniStat label="Average sleep" value={dur(sum.avgSessionMs)} sub="per session" />
      {sum.averagedDays > 0 && (
        <p className="col-span-2 text-caption text-muted">
          {sum.includesToday
            ? "Only today has sleep logged so far, and today isn't over: these averages will settle."
            : `Averages use the ${sum.averagedDays} full ${sum.averagedDays === 1 ? "day" : "days"} with sleep logged; today counts once it's over.`}
        </p>
      )}
    </div>
  );
}

function DayView({ day, now }: { day: number; now: number }) {
  const { events } = useData();
  const sheet = useSessionSheet();
  const s = summarizePeriod(events, day, addDays(day, 1), now);
  const st = s.days[0]?.stats;
  const segs = dayTimeline(events, day, now);
  const sessions = sleepsOverlapping(events, day, addDays(day, 1), now);
  const key = dayKey(day);
  const history = (f?: string) => `/sleep/history?day=${key}${f ? `&filter=${f}` : ""}`;
  if (!st) return <EmptyState title="Nothing here yet">This day is still ahead.</EmptyState>;
  return (
    <>
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-headline text-ink">24 hours</h2>
          <SleepLegend />
        </div>
        <DayStrip dayStart={day} segments={segs} now={now} height="h-12" label={`Sleep on ${formatLongDate(day)}`} />
      </Card>
      <Section title="Totals" id="an-day-totals">
        <div className="grid grid-cols-2 gap-2.5">
          <MiniStat label="Total" value={<Duration ms={st.sleepMs} />} sub="midnight to midnight" href={history()} actionLabel="Show this day's history" />
          <MiniStat
            label="Longest stretch"
            value={<Duration ms={st.longestSleepMs} />}
            sub="single sleep"
            onClick={st.longestSleepId ? () => sheet.open(st.longestSleepId!) : undefined}
            actionLabel="Open the longest sleep"
          />
          <MiniStat label="Night" value={<Duration ms={st.nightMs} />} href={history("night")} actionLabel="Show night sessions" />
          <MiniStat label="Naps" value={<Duration ms={st.napMs} />} sub={`${st.naps} ${st.naps === 1 ? "nap" : "naps"}`} href={history("nap")} actionLabel="Show naps" />
        </div>
      </Section>
      <Section title="Sleeps" id="an-day-list">
        <SessionList
          sessions={sessions}
          now={now}
          dayStart={day}
          highlightId={st.longestSleepId}
          highlightLabel="Longest"
          empty={<EmptyState title="No sleep logged">Nothing was logged on this day.</EmptyState>}
        />
      </Section>
    </>
  );
}

function WeekTimeline({ start, now }: { start: number; now: number }) {
  const { events } = useData();
  const today = startOfDay(now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d <= today);
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-headline text-ink">Sleep timeline</h2>
        <SleepLegend />
      </div>
      <ul className="flex flex-col gap-2">
        {days.map((d, i) => (
          <li key={d} className="grid grid-cols-[44px_1fr] items-start gap-2">
            <span className="pt-1 text-micro font-extrabold text-muted">{d === today ? "Today" : weekdayShort(d)}</span>
            <DayStrip
              dayStart={d}
              segments={dayTimeline(events, d, now)}
              now={now}
              ticks={i === days.length - 1}
              height="h-6"
              label={`Sleep on ${formatLongDate(d)}`}
            />
          </li>
        ))}
      </ul>
      <p className="mt-2 text-caption text-muted">Each row is midnight to midnight. Tap a block to open that sleep.</p>
    </Card>
  );
}

function PeriodView({ view, start, end, now }: { view: "week" | "month"; start: number; end: number; now: number }) {
  const { events } = useData();
  const router = useRouter();
  const today = startOfDay(now);
  const sum = summarizePeriod(events, start, end, now);
  const prevStart = view === "week" ? addDays(start, -7) : addMonths(start, -1);
  const prev = summarizePeriod(events, prevStart, start, now);
  const openDay = (d: ChartDatum) => router.push(`/sleep/history?day=${dayKey(Number(d.key))}`);
  const history = (f?: string) => `/sleep/history?day=${dayKey(Math.min(addDays(end, -1), today))}${f ? `&filter=${f}` : ""}`;

  const allDays = Array.from({ length: Math.round((end - start) / (24 * HOUR)) + 1 }, (_, i) => addDays(start, i)).filter((d) => d < end);
  const data: ChartDatum[] = allDays.map((day) => {
    const e = sum.days.find((x) => x.day === day);
    const date = new Date(day).getDate();
    return {
      key: String(day),
      label: view === "week" ? (day === today ? "Today" : weekdayShort(day)) : date === 1 || date % 5 === 0 ? String(date) : "",
      fullLabel: formatDayLabel(day, today),
      values: { night: (e?.stats.nightMs ?? 0) / HOUR, naps: (e?.stats.napMs ?? 0) / HOUR },
      highlight: day === today,
    };
  });

  // Weekly averages for the trend (last 8 weeks up to the end of this period).
  const lastWeek = startOfWeek(Math.min(addDays(end, -1), now));
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(lastWeek, -7 * (7 - i)));
  const trend: ChartDatum[] = weeks.map((w, i) => {
    const s = summarizePeriod(events, w, addDays(w, 7), now);
    // Month name only where the month changes, so 8 labels fit on a phone.
    const newMonth = i === 0 || new Date(w).getMonth() !== new Date(weeks[i - 1]).getMonth();
    return {
      key: String(w),
      label: newMonth ? fmtShort(w).replace(/\s/g, " ") : String(new Date(w).getDate()),
      fullLabel: `Week of ${fmtShort(w)}${s.averagedDays ? ` · ${s.averagedDays} days` : " · nothing logged"}`,
      values: { night: (s.avgNightMs ?? 0) / HOUR, naps: (s.avgNapMs ?? 0) / HOUR },
      highlight: w === startOfWeek(now),
    };
  });

  return (
    <>
      <PeriodTiles sum={sum} prev={prev} view={view} history={history} />
      <Section title={view === "week" ? "Each day" : "Each day this month"} id="an-chart">
        <ChartCard
          title="Hours of sleep"
          note="Night sleep and naps on the day they happened. Tap a day to open it."
          series={SERIES}
          data={data}
          format={hoursLabel}
          tickStep={4}
          onSelect={openDay}
          reference={sum.avgPerDayMs ? { value: sum.avgPerDayMs / HOUR, label: `avg ${hoursLabel(sum.avgPerDayMs / HOUR)}` } : undefined}
        />
      </Section>
      {view === "week" ? (
        <Section title="Timeline" id="an-timeline">
          <WeekTimeline start={start} now={now} />
        </Section>
      ) : (
        <Section title="Weekly trend" id="an-trend">
          <ChartCard
            title="Average a day, by week"
            note="Night and naps averaged over the logged days of each week. Tap a week to open it."
            series={SERIES}
            data={trend}
            format={hoursLabel}
            tickStep={4}
            onSelect={(d) => router.push(`/sleep/analytics?view=week&day=${dayKey(Number(d.key))}`)}
          />
        </Section>
      )}
    </>
  );
}

export function SleepAnalyticsScreen({ initialView, initialDay }: { initialView?: View; initialDay?: number | null }) {
  const now = useNow("minute");
  const today = startOfDay(now);
  const [view, setView] = useState<View>(initialView ?? "week");
  const [anchor, setAnchor] = useState<number>(initialDay && initialDay <= today ? initialDay : today);
  const { start, end } = periodOf(view, anchor);
  const atLatest = end > today;

  let body: ReactNode;
  if (view === "day") body = <DayView day={start} now={now} />;
  else body = <PeriodView key={`${view}-${start}`} view={view} start={start} end={end} now={now} />;

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now)} title="Sleep" below={<SleepTabs />} />
      <Segmented
        label="Period"
        value={view}
        onChange={(v) => setView(v)}
        options={[
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ]}
      />
      <div className="mt-3 mb-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setAnchor((a) => shift(view, view === "day" ? a : start, -1))}
          aria-label={`Previous ${view}`}
          className="press grid size-11 place-items-center rounded-full text-ink hover:bg-sunk"
        >
          <ChevronLeft className="size-5" />
        </button>
        <h2 className="min-w-0 truncate text-center text-headline font-extrabold text-ink" aria-live="polite">
          {titleOf(view, start, end, today)}
        </h2>
        <button
          type="button"
          onClick={() => setAnchor((a) => Math.min(today, shift(view, view === "day" ? a : start, 1)))}
          disabled={atLatest}
          aria-label={`Next ${view}`}
          className="press grid size-11 place-items-center rounded-full text-ink hover:bg-sunk disabled:opacity-30"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>
      <div className="lg:max-w-[720px]">{body}</div>
    </>
  );
}

/** Reads ?view=&day= (e.g. from the weekly trend) and starts the screen there. */
export function SleepAnalyticsRoute() {
  const q = useSearchParams();
  const v = q.get("view");
  return (
    <SleepAnalyticsScreen
      key={q.toString()}
      initialView={v === "day" || v === "week" || v === "month" ? v : undefined}
      initialDay={parseDayKey(q.get("day"))}
    />
  );
}
