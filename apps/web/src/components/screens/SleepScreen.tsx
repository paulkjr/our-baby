"use client";

import { ChevronRight, History, Pencil, Play, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MoonIcon, NapIcon } from "@/components/art/icons";
import { useLog } from "@/components/log/context";
import { useFeedback } from "@/components/log/forms";
import { OwletSummaryCard } from "@/components/owlet/OwletCards";
import { PageHeader } from "@/components/shell/PageHeader";
import { SessionList } from "@/components/sleep/SessionList";
import { useSessionSheet } from "@/components/sleep/SessionSheet";
import { SleepTabs } from "@/components/sleep/SleepTabs";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Segmented } from "@/components/ui/Segmented";
import { TimerRing } from "@/components/ui/TimerRing";
import { Duration } from "@/components/ui/Value";
import { useNow } from "@/lib/clock";
import { inferSleepKind, runningOf } from "@/lib/events";
import { ageWakeWindow, nextSleepEstimate } from "@/lib/predictions";
import { sleepsOverlapping } from "@/lib/sleep-analytics";
import { dayStats, lastWhere } from "@/lib/stats";
import { actions, useData, useUnits } from "@/lib/store";
import { addDays, ageInWeeks, dayKey, formatClock, formatDuration, formatLongDate, HOUR, ms, startOfDay } from "@/lib/time";
import type { SleepKind } from "@/lib/types";
import { ChartCard, hoursLabel, MiniStat, Section, weekData } from "./shared";

function SleepTimer() {
  const u = useUnits();
  const { events, baby } = useData();
  const now = useNow("second");
  const log = useLog();
  const fb = useFeedback();
  const running = runningOf(events, "sleep");
  const [kind, setKind] = useState<SleepKind>(() => inferSleepKind(now));

  if (running) {
    const elapsed = now - ms(running.startAt);
    return (
      <Card className="p-5">
        <TimerRing progress={(elapsed % HOUR) / HOUR} color="var(--sleep)" running>
          <span className="eyebrow flex items-center gap-1.5">
            <span className="pulse-dot size-2 rounded-full bg-sleep text-sleep" />
            {running.detail.kind === "night" ? "Night sleep" : "Napping"}
          </span>
          <span className="font-display mt-1 text-display-xl text-ink tabular">{formatClock(elapsed)}</span>
          <span className="text-caption text-muted">since {u.time(ms(running.startAt))}</span>
        </TimerRing>
        <div className="mt-5 flex gap-3">
          <Button
            size="lg"
            className="flex-1"
            icon={<Square className="size-4 fill-current" />}
            onClick={() => {
              const id = actions.stop("sleep");
              fb.stopped(`Sleep ended · ${formatDuration(elapsed)}`, id);
            }}
          >
            Wake up
          </Button>
          <Button size="lg" variant="secondary" icon={<Pencil className="size-5" />} onClick={() => log.edit(running.id)}>
            Edit
          </Button>
        </div>
      </Card>
    );
  }

  const lastSleep = lastWhere(events, now, (e) => e.type === "sleep" && e.endAt !== null);
  const awake = lastSleep?.endAt ? now - ms(lastSleep.endAt) : null;
  const range = ageWakeWindow(ageInWeeks(ms(baby.birthAt), now));
  const est = nextSleepEstimate(events, now, ms(baby.birthAt));

  return (
    <Card className="p-5">
      <TimerRing progress={awake ? awake / (range.max * 60_000) : 0} color="var(--feed)">
        <span className="eyebrow">Awake for</span>
        <span className="font-display mt-1 text-display-xl text-ink tabular">{awake !== null ? formatDuration(awake) : "—"}</span>
        <span className="max-w-[22ch] text-caption text-muted">
          {est ? (est.overdue ? "Sleep window: now (estimate)" : `Next sleep ~${u.time(est.at)}`) : `Typical awake time ${range.min}–${range.max} min`}
        </span>
      </TimerRing>
      <Segmented
        className="mt-5"
        size="lg"
        label="Sleep type"
        value={kind}
        onChange={setKind}
        options={[
          { value: "nap", label: "Nap", icon: <NapIcon className="size-5" /> },
          { value: "night", label: "Night", icon: <MoonIcon className="size-5" /> },
        ]}
      />
      <div className="mt-3 flex gap-3">
        <Button
          size="lg"
          className="flex-1"
          icon={<Play className="size-5 fill-current" />}
          onClick={() => {
            const id = actions.startSleep(kind);
            fb.logged(`${kind === "night" ? "Night sleep" : "Nap"} timer started`, id);
          }}
        >
          Start {kind === "night" ? "night sleep" : "nap"}
        </Button>
        <Button
          size="lg"
          variant="secondary"
          aria-label="Log a past sleep"
          icon={<History className="size-5" />}
          onClick={() => log.open("sleep", { mode: "past" })}
        >
          Past
        </Button>
      </div>
    </Card>
  );
}

export function SleepScreen() {
  const { events } = useData();
  const now = useNow("minute");
  const router = useRouter();
  const sheet = useSessionSheet();
  const today = startOfDay(now);
  const s = dayStats(events, today, now);
  const todays = sleepsOverlapping(events, today, addDays(today, 1), now);
  const key = dayKey(today);
  const history = (filter?: string) => `/sleep/history?day=${key}${filter ? `&filter=${filter}` : ""}`;

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now)} title="Sleep" below={<SleepTabs />} />
      <div className="lg:grid lg:grid-cols-2 lg:gap-8">
        <div>
          <SleepTimer />
          <OwletSummaryCard />
          <Section title="Today" id="sleep-today">
            <div className="grid grid-cols-2 gap-2.5">
              <MiniStat
                label="Total"
                value={<Duration ms={s.sleepMs} />}
                sub="since midnight"
                href={history()}
                actionLabel={`Total sleep today: ${formatDuration(s.sleepMs)}. Show today's history`}
              />
              <MiniStat
                label="Longest stretch"
                value={<Duration ms={s.longestSleepMs} />}
                sub="single sleep"
                onClick={s.longestSleepId ? () => sheet.open(s.longestSleepId!) : undefined}
                actionLabel={`Longest stretch: ${formatDuration(s.longestSleepMs)}. Open that sleep`}
              />
              <MiniStat
                label="Night"
                value={<Duration ms={s.nightMs} />}
                sub="overnight sleep"
                href={history("night")}
                actionLabel={`Night sleep today: ${formatDuration(s.nightMs)}. Show night sessions`}
              />
              <MiniStat
                label="Naps"
                value={<Duration ms={s.napMs} />}
                sub={`${s.naps} ${s.naps === 1 ? "nap" : "naps"}`}
                href={history("nap")}
                actionLabel={`Naps today: ${s.naps}, ${formatDuration(s.napMs)}. Show naps`}
              />
            </div>
          </Section>
        </div>
        <div>
          <Section
            title="Last 7 days"
            id="sleep-week"
            action={
              <Link href="/sleep/analytics" className="press -mr-2 inline-flex h-10 items-center gap-0.5 rounded-[12px] px-2 text-caption font-extrabold text-primary hover:bg-sunk">
                Analytics
                <ChevronRight className="size-4" />
              </Link>
            }
          >
            <ChartCard
              title="Hours of sleep"
              note="Night sleep and naps, counted on the day they happened. Tap a day to see it."
              series={[
                { key: "night", label: "Night", color: "var(--chart-night)" },
                { key: "naps", label: "Naps", color: "var(--chart-nap)" },
              ]}
              data={weekData(events, now, today, (d) => ({ night: d.nightMs / HOUR, naps: d.napMs / HOUR }))}
              format={hoursLabel}
              tickStep={4}
              onSelect={(d) => router.push(`/sleep/history?day=${dayKey(Number(d.key))}`)}
            />
          </Section>
          <Section title="Today's sleeps" id="sleep-list">
            <SessionList
              sessions={todays}
              now={now}
              dayStart={today}
              highlightId={s.longestSleepId}
              highlightLabel="Longest"
              empty={<EmptyState title="No sleep logged today">Start a timer above, or log a past sleep.</EmptyState>}
            />
          </Section>
        </div>
      </div>
    </>
  );
}
