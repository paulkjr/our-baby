"use client";

import { ArrowLeftRight, History, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { BottleIcon } from "@/components/art/icons";
import { useLog } from "@/components/log/context";
import { EventList } from "@/components/log/EventRow";
import { SideButton, useFeedback } from "@/components/log/forms";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconBadge } from "@/components/ui/StatTile";
import { TimerRing } from "@/components/ui/TimerRing";
import { Duration, Quantity } from "@/components/ui/Value";
import { useNow } from "@/lib/clock";
import { breastDurations, currentSide, nextBreastSide, runningOf } from "@/lib/events";
import { nextFeedEstimate } from "@/lib/predictions";
import { avgFeedIntervalMs, dayStats, eventsOnDay, isFeed, lastWhere } from "@/lib/stats";
import { actions, useData, useUnits } from "@/lib/store";
import { dayKey, formatAgo, formatClock, formatDuration, formatLongDate, MIN, ms, startOfDay } from "@/lib/time";
import { displayParts, toDisplay } from "@/lib/units";
import type { Side } from "@/lib/types";
import { ChartCard, MiniStat, Section, weekData } from "./shared";

const SIDE: Record<Side, string> = { L: "Left", R: "Right" };

function BreastTimer() {
  const { events } = useData();
  const now = useNow("second");
  const log = useLog();
  const fb = useFeedback();
  const running = runningOf(events, "breastfeed");
  const suggested = nextBreastSide(events);

  if (running) {
    const d = breastDurations(running, now);
    const side = currentSide(running);
    const seg = running.detail.segments[running.detail.segments.length - 1];
    const onSide = now - ms(seg.startAt);
    return (
      <Card className="p-5">
        <TimerRing progress={onSide / (20 * MIN)} color="var(--feed)" running>
          <span className="eyebrow flex items-center gap-1.5">
            <span className="pulse-dot size-2 rounded-full bg-feed text-feed" />
            {SIDE[side]} side
          </span>
          <span className="font-display mt-1 text-display-xl text-ink tabular">{formatClock(d.L + d.R)}</span>
          <span className="text-caption text-muted tabular">
            L {formatDuration(d.L)} · R {formatDuration(d.R)}
          </span>
        </TimerRing>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button size="lg" variant="secondary" icon={<ArrowLeftRight className="size-5" />} onClick={() => actions.switchSide()}>
            Switch to {SIDE[side === "L" ? "R" : "L"].toLowerCase()}
          </Button>
          <Button
            size="lg"
            icon={<Square className="size-4 fill-current" />}
            onClick={() => {
              const id = actions.stop("breastfeed");
              fb.stopped(`Breastfeed saved · ${formatDuration(d.L + d.R)}`, id);
            }}
          >
            Stop
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-title text-ink">Breastfeed</h2>
        <p className="text-caption text-muted">
          Next side: <strong className="text-ink">{SIDE[suggested]}</strong>
        </p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {(["L", "R"] as const).map((s) => (
          <SideButton
            key={s}
            side={s}
            suggested={s === suggested}
            onClick={() => {
              const id = actions.startBreast(s);
              fb.logged(`Feeding timer started · ${SIDE[s]}`, id);
            }}
          />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button size="lg" variant="secondary" icon={<BottleIcon className="size-5" />} onClick={() => log.open("bottle")}>
          Bottle
        </Button>
        <Button size="lg" variant="secondary" icon={<History className="size-5" />} onClick={() => log.open("breast", { mode: "past" })}>
          Past feed
        </Button>
      </div>
    </Card>
  );
}

export function FeedingScreen() {
  const u = useUnits();
  const { events } = useData();
  const now = useNow("minute");
  const today = startOfDay(now);
  const s = dayStats(events, today, now);
  const router = useRouter();
  /** The journal on that day, showing feeds only. */
  const history = (day: number) => `/journal?day=${dayKey(day)}&filter=feeding`;
  const avg = avgFeedIntervalMs(events, now);
  const last = lastWhere(events, now, isFeed);
  const est = nextFeedEstimate(events, now);
  const todays = eventsOnDay(events, today).filter(isFeed);

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now)} title="Feeding" />
      <div className="lg:grid lg:grid-cols-2 lg:gap-8">
        <div>
          <BreastTimer />
          {est && (
            <div className="mt-4 flex items-center gap-3 rounded-card bg-feed-tint/70 px-4 py-3.5 night:bg-feed-tint">
              <IconBadge tone="feed" size="sm">
                <BottleIcon className="size-4.5" />
              </IconBadge>
              <p className="min-w-0 flex-1 text-callout text-ink">
                {est.overdue ? (
                  <>
                    <strong>Next feed may be due now</strong> <span className="text-muted">(estimate)</span>
                  </>
                ) : (
                  <>
                    Next feed <strong>around {u.time(est.at)}</strong>{" "}
                    <span className="text-muted">· in {formatDuration(est.dueInMs)} (estimate)</span>
                  </>
                )}
              </p>
            </div>
          )}
          <Section title="Today" id="feed-today">
            <div className="grid grid-cols-2 gap-2.5">
              <MiniStat
                label="Feeds"
                value={<Quantity value={s.feeds} />}
                sub={`${s.bottles} bottle · ${s.breastfeeds} breast`}
                href={history(today)}
                actionLabel={`Feeds today: ${s.feeds}. Show today's feeds`}
              />
              <MiniStat
                label="Bottle total"
                value={u.parts("volume", s.bottleMl).map((p) => (
                  <Quantity key={p.unit} value={p.value} unit={p.unit} />
                ))}
                sub={`${s.bottles} ${s.bottles === 1 ? "bottle" : "bottles"}`}
                href={history(today)}
                actionLabel={`Bottles today: ${s.bottles}. Show today's feeds`}
              />
              <MiniStat
                label="Breast time"
                value={<Duration ms={s.breastMs} />}
                sub="both sides"
                href={history(today)}
                actionLabel={`Breast time today: ${formatDuration(s.breastMs)}. Show today's feeds`}
              />
              <MiniStat
                label="Average gap"
                value={avg ? <Duration ms={avg} /> : "—"}
                sub={last ? `last feed ${formatAgo(Math.max(0, now - ms(last.startAt)))}` : "last 24 hours"}
              />
            </div>
          </Section>
        </div>
        <div>
          <Section title="Last 7 days" id="feed-week">
            <ChartCard
              title="Bottle intake"
              note={`${u.spec.volume.name} per day; breastfeeds are counted in the feed totals. Tap a day to see it.`}
              series={[{ key: "bottle", label: `Bottle (${u.spec.volume.symbol})`, color: "var(--chart-feed)" }]}
              data={weekData(events, now, today, (d) => ({ bottle: toDisplay(u.spec.volume, d.bottleMl) }))}
              format={(v) => displayParts(u.spec.volume, v)[0].value}
              tickStep={u.spec.volume.unit === "floz" ? 8 : 200}
              onSelect={(d) => router.push(history(Number(d.key)))}
            />
          </Section>
          <Section title="Today's feeds" id="feed-list">
            <EventList
              events={todays}
              now={now}
              empty={<EmptyState title="No feeds yet today">Start a breastfeed timer or log a bottle.</EmptyState>}
            />
          </Section>
        </div>
      </div>
    </>
  );
}
