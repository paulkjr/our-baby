"use client";

import { ArrowLeftRight, ArrowRight, CalendarDays, ChevronRight, Info, Pencil, Square } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ForestScene } from "@/components/art/ForestScene";
import { itemWhen } from "@/components/calendar/ItemSheets";
import { BottleIcon, BreastIcon, DiaperIcon, MoonIcon, NapIcon } from "@/components/art/icons";
import { useLog } from "@/components/log/context";
import { EventList } from "@/components/log/EventRow";
import { useFeedback } from "@/components/log/forms";
import { DemoPill } from "@/components/family/DemoMode";
import { FamilyButton } from "@/components/shell/PageHeader";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { Card, SectionTitle } from "@/components/ui/Card";
import { cx } from "@/components/ui/cx";
import { EmptyState } from "@/components/ui/EmptyState";
import { BabyAvatar } from "@/components/family/Photos";
import { IconBadge, type Tone } from "@/components/ui/StatTile";
import { Duration, Quantity } from "@/components/ui/Value";
import { useNow } from "@/lib/clock";
import { activeEvents, breastDurations, currentSide, eventTitle, nextBreastSide, runningOf } from "@/lib/events";
import { nextFeedEstimate, nextSleepEstimate, type Estimate } from "@/lib/predictions";
import { byNewest, dayStats, FUTURE_TOLERANCE, isFeed, lastWhere } from "@/lib/stats";
import { actions, useData, useUnits } from "@/lib/store";
import { formatAge, formatAgo, formatClock, formatDuration, formatLongDate, greeting, ms, startOfDay } from "@/lib/time";
import type { BreastfeedEvent, SleepEvent } from "@/lib/types";

const SIDE = { L: "Left", R: "Right" } as const;

// ------------------------------------------------------------------ hero

function SleepingHero({ sleep }: { sleep: SleepEvent }) {
  const u = useUnits();
  const now = useNow("second");
  const log = useLog();
  const fb = useFeedback();
  const elapsed = now - ms(sleep.startAt);
  return (
    <div>
      <p className="eyebrow flex items-center gap-2">
        <span className="pulse-dot size-2 rounded-full bg-sleep text-sleep" />
        {sleep.detail.kind === "night" ? "Night sleep" : "Napping"} · since {u.time(ms(sleep.startAt))}
      </p>
      <p className="font-display mt-2 text-display-xl text-ink tabular" aria-live="off">
        {formatClock(elapsed)}
      </p>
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
        <Button size="lg" variant="secondary" aria-label="Edit this sleep" onClick={() => log.edit(sleep.id)} className="px-5">
          <Pencil className="size-5" />
        </Button>
      </div>
    </div>
  );
}

function FeedingHero({ feed }: { feed: BreastfeedEvent }) {
  const now = useNow("second");
  const fb = useFeedback();
  const d = breastDurations(feed, now);
  return (
    <div>
      <p className="eyebrow flex items-center gap-2">
        <span className="pulse-dot size-2 rounded-full bg-feed text-feed" />
        Breastfeeding · {SIDE[currentSide(feed)]} side
      </p>
      <p className="font-display mt-2 text-display-xl text-ink tabular">{formatClock(d.L + d.R)}</p>
      <p className="mt-1 text-caption text-muted tabular">
        Left {formatDuration(d.L)} · Right {formatDuration(d.R)}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button size="lg" variant="secondary" icon={<ArrowLeftRight className="size-5" />} onClick={() => actions.switchSide()}>
          Switch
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
    </div>
  );
}

function EstimateRow({
  tone,
  icon,
  label,
  est,
  now,
  fallback,
}: {
  tone: Tone;
  icon: ReactNode;
  label: string;
  est: Estimate | null;
  now: number;
  fallback: string;
}) {
  const u = useUnits();
  return (
    <div className="flex items-center gap-3">
      <IconBadge tone={tone}>{icon}</IconBadge>
      <div className="min-w-0 flex-1">
        <p className="text-callout font-extrabold text-ink">{label}</p>
        <p className="truncate text-caption text-muted tabular">
          {est ? `around ${u.time(est.at)}` : fallback}
        </p>
      </div>
      {est && (
        <p
          className={cx(
            "font-display shrink-0 text-title tabular",
            est.overdue ? "text-warm" : "text-ink",
          )}
        >
          {est.overdue ? "Due now" : est.at - now < 60_000 ? "Now" : <>in {formatDuration(est.dueInMs)}</>}
        </p>
      )}
    </div>
  );
}

function NextUp({ now }: { now: number }) {
  const { events, baby } = useData();
  const feed = nextFeedEstimate(events, now);
  const sleep = nextSleepEstimate(events, now, ms(baby.birthAt));
  const bedtime = sleep && new Date(sleep.at).getHours() >= 18;
  const rows = [
    <EstimateRow key="feed" tone="feed" icon={<BottleIcon className="size-5" />} label="Feed" est={feed} now={now} fallback="Log a feed to see an estimate" />,
    <EstimateRow
      key="sleep"
      tone="sleep"
      icon={bedtime ? <MoonIcon className="size-5" /> : <NapIcon className="size-5" />}
      label={bedtime ? "Bedtime" : "Next nap"}
      est={sleep}
      now={now}
      fallback="Log a sleep to see an estimate"
    />,
  ];
  // Whichever is due first goes on top.
  if (feed && sleep && sleep.at < feed.at) rows.reverse();
  return (
    <div>
      <p className="eyebrow">Next up · estimates</p>
      <div className="mt-3 flex flex-col gap-3.5">{rows}</div>
      <details className="group mt-4 rounded-[14px] bg-sunk/70 px-3.5 py-2.5 text-caption text-muted night:bg-raised">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 font-bold text-ink [&::-webkit-details-marker]:hidden">
          <Info className="size-4 text-muted" />
          How these are estimated
          <ChevronRight className="ml-auto size-4 transition-transform group-open:rotate-90" />
        </summary>
        <p className="mt-2">
          Feed: {feed ? feed.basis : "needs at least one logged feed"}. Sleep:{" "}
          {sleep ? sleep.basis : "needs a finished sleep"}. These are rough guides from your own log, not medical advice.
        </p>
      </details>
    </div>
  );
}

function Hero({ now }: { now: number }) {
  const { events, baby } = useData();
  const sleeping = runningOf(events, "sleep");
  const feeding = runningOf(events, "breastfeed");
  return (
    <Card className="overflow-hidden">
      <div className="relative h-[136px]">
        <ForestScene className="absolute inset-0 h-full w-full" />
        <div className="absolute bottom-3 left-4 flex items-center gap-2 rounded-full bg-surface/90 py-1 pr-3 pl-1.5 shadow-card backdrop-blur night:bg-surface/85">
          <BabyAvatar
            size={24}
            fallback={
              <span className="grid size-6 place-items-center rounded-full bg-care-tint text-micro font-extrabold text-primary">
                {baby.name.charAt(0)}
              </span>
            }
          />
          <span className="text-caption font-extrabold text-ink">{baby.name}</span>
          <span className="text-caption text-muted">{formatAge(ms(baby.birthAt), now)}</span>
        </div>
      </div>
      <div className="p-5">
        {sleeping ? <SleepingHero sleep={sleeping} /> : feeding ? <FeedingHero feed={feeding} /> : <NextUp now={now} />}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------ since chips

function SinceChips({ now }: { now: number }) {
  const { events } = useData();
  const lastFeed = lastWhere(events, now, isFeed);
  const lastDiaper = lastWhere(events, now, (e) => e.type === "diaper");
  const sleeping = runningOf(events, "sleep");
  const feeding = runningOf(events, "breastfeed");
  const lastSleep = lastWhere(events, now, (e) => e.type === "sleep" && e.endAt !== null);
  const chips: { label: string; value: string }[] = [];
  if (feeding) chips.push({ label: "Feeding now", value: `${SIDE[currentSide(feeding)]} side` });
  else {
    if (lastFeed) chips.push({ label: "Last feed", value: formatAgo(Math.max(0, now - ms(lastFeed.startAt))) });
    chips.push({ label: "Next side", value: SIDE[nextBreastSide(events)] });
  }
  if (lastDiaper) chips.push({ label: "Last diaper", value: formatAgo(Math.max(0, now - ms(lastDiaper.startAt))) });
  if (!sleeping && lastSleep?.endAt) chips.push({ label: "Awake for", value: formatDuration(Math.max(0, now - ms(lastSleep.endAt))) });

  return (
    <ul className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:px-0" aria-label="Since last">
      {chips.map((c) => (
        <li
          key={c.label}
          className="shrink-0 rounded-[14px] bg-surface px-3.5 py-2 shadow-card ring-1 ring-line/50 night:ring-line"
        >
          <span className="block text-micro font-extrabold tracking-wider text-muted uppercase">{c.label}</span>
          <span className="block text-callout font-extrabold text-ink tabular">{c.value}</span>
        </li>
      ))}
    </ul>
  );
}

// -------------------------------------------------------------- quick log

function QuickLog() {
  const { events } = useData();
  const log = useLog();
  const fb = useFeedback();
  const sleeping = runningOf(events, "sleep");
  const feeding = runningOf(events, "breastfeed");

  const tiles: { key: string; label: string; sub: string; tone: Tone; icon: ReactNode; onClick: () => void }[] = [
    { key: "bottle", label: "Bottle", sub: "Log amount", tone: "feed", icon: <BottleIcon className="size-7" />, onClick: () => log.open("bottle") },
    {
      key: "breast",
      label: "Breast",
      sub: feeding ? "Feeding now" : `Start ${SIDE[nextBreastSide(events)].toLowerCase()}`,
      tone: "feed",
      icon: <BreastIcon className="size-7" />,
      onClick: () => log.open("breast"),
    },
    sleeping
      ? {
          key: "sleep",
          label: "Wake up",
          sub: "End sleep",
          tone: "sleep",
          icon: <NapIcon className="size-7" />,
          onClick: () => {
            const elapsed = Date.now() - ms(sleeping.startAt);
            const id = actions.stop("sleep");
            fb.stopped(`Sleep ended · ${formatDuration(elapsed)}`, id);
          },
        }
      : { key: "sleep", label: "Sleep", sub: "Start timer", tone: "sleep", icon: <MoonIcon className="size-7" />, onClick: () => log.open("sleep") },
    { key: "diaper", label: "Diaper", sub: "Wet · dirty", tone: "diaper", icon: <DiaperIcon className="size-7" />, onClick: () => log.open("diaper") },
  ];

  const bg: Record<Tone, string> = {
    feed: "bg-feed-tint hover:brightness-[0.98]",
    sleep: "bg-sleep-tint hover:brightness-[0.98]",
    diaper: "bg-diaper-tint hover:brightness-[0.98]",
    care: "bg-care-tint",
  };
  const fg: Record<Tone, string> = { feed: "text-feed", sleep: "text-sleep", diaper: "text-diaper", care: "text-care" };

  return (
    <section aria-labelledby="quick-log" className="mt-7">
      <SectionTitle id="quick-log">Quick log</SectionTitle>
      <div className="grid grid-cols-4 gap-2.5">
        {tiles.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={t.onClick}
            className={cx("press flex flex-col items-center gap-1.5 rounded-card px-1 pt-3.5 pb-3 text-center", bg[t.tone])}
          >
            <span className={cx("grid size-11 place-items-center rounded-full bg-surface/80 night:bg-bg/40", fg[t.tone])}>{t.icon}</span>
            <span className="text-callout leading-tight font-extrabold text-ink">{t.label}</span>
            <span className="-mt-1 text-micro font-semibold text-muted">{t.sub}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------ today summary

function TodaySummary({ now }: { now: number }) {
  const u = useUnits();
  const { events, items } = useData();
  const s = dayStats(events, startOfDay(now), now);
  // The next planned thing (appointment, vaccination…) that hasn't ended yet.
  const next = items
    .filter((i) => i.deletedAt === null && Math.max(ms(i.startAt), i.endAt ? ms(i.endAt) : 0) > now)
    .sort((a, b) => ms(a.startAt) - ms(b.startAt))[0];
  const rows: { href: string; tone: Tone; icon: ReactNode; label: string; value: ReactNode; sub: string }[] = [
    {
      href: "/feeding",
      tone: "feed",
      icon: <BottleIcon className="size-5" />,
      label: "Feeding",
      value: <Quantity value={s.feeds} unit={s.feeds === 1 ? "feed" : "feeds"} />,
      sub: `${u.volume(s.bottleMl)} bottle · ${formatDuration(s.breastMs)} breast`,
    },
    {
      href: "/sleep",
      tone: "sleep",
      icon: <MoonIcon className="size-5" />,
      label: "Sleep",
      value: <Duration ms={s.sleepMs} />,
      sub: `${s.naps} ${s.naps === 1 ? "nap" : "naps"} · longest ${formatDuration(s.longestSleepMs)}`,
    },
    {
      href: "/diaper",
      tone: "diaper",
      icon: <DiaperIcon className="size-5" />,
      label: "Diapers",
      value: <Quantity value={s.diapers} unit="changes" />,
      sub: `${s.wet} wet · ${s.dirty} dirty`,
    },
    {
      href: "/calendar",
      tone: "care",
      icon: <CalendarDays className="size-5" />,
      label: next ? "Coming up" : "Calendar",
      value: next ? next.title || "Untitled" : "Nothing planned",
      sub: next ? itemWhen(next, u.time) : "Plans, sleep, feeds and diapers by day",
    },
  ];
  return (
    <section aria-labelledby="today" className="mt-7">
      <SectionTitle
        id="today"
        action={
          <Link href="/journal" className="press inline-flex h-11 items-center gap-1 rounded-full px-2 text-caption font-bold text-primary">
            Journal <ArrowRight className="size-4" />
          </Link>
        }
      >
        Today
      </SectionTitle>
      <div className="grid gap-2.5">
        {rows.map((r) => (
          <Link
            key={r.href}
            href={r.href}
            className="press flex items-center gap-3.5 rounded-card bg-surface p-4 shadow-card ring-1 ring-line/50 hover:ring-line night:ring-line"
          >
            <IconBadge tone={r.tone}>{r.icon}</IconBadge>
            <span className="min-w-0 flex-1">
              <span className="eyebrow block">{r.label}</span>
              <span className="font-display block text-title text-ink">{r.value}</span>
              <span className="block truncate text-caption text-muted tabular">{r.sub}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-muted" />
          </Link>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ recent

function Recent({ now }: { now: number }) {
  const u = useUnits();
  const { events } = useData();
  const log = useLog();
  const recent = activeEvents(events)
    .filter((e) => ms(e.startAt) < now + FUTURE_TOLERANCE)
    .sort(byNewest)
    .slice(0, 6);
  return (
    <section aria-labelledby="recent" className="mt-7">
      <SectionTitle
        id="recent"
        action={
          <Link href="/journal" className="press inline-flex h-11 items-center gap-1 rounded-full px-2 text-caption font-bold text-primary">
            See all <ArrowRight className="size-4" />
          </Link>
        }
      >
        Recent
      </SectionTitle>
      <EventList
        events={recent}
        now={now}
        empty={
          <EmptyState title="Nothing logged yet" action={<Button onClick={() => log.open("chooser")}>Add the first entry</Button>}>
            Your feeds, sleeps and diapers will appear here.
          </EmptyState>
        }
      />
      {recent.length > 0 && (
        <p className="mt-3 text-center text-micro text-muted">
          Latest: {eventTitle(recent[0]).toLowerCase()} at {u.time(ms(recent[0].startAt))} · tap any entry to edit
        </p>
      )}
    </section>
  );
}

// -------------------------------------------------------------------- page

export function HomeScreen() {
  const { parents, currentParentId } = useData();
  const now = useNow("minute");
  const parent = parents.find((p) => p.id === currentParentId);

  return (
    <>
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1 className="font-display mt-1 text-display text-ink">
            {greeting(new Date(now).getHours())}
            {parent && <span className="text-muted">, {parent.name}</span>}
          </h1>
          <DemoPill />
        </div>
        <div className="flex shrink-0 items-center gap-2 pt-1">
          <ThemeToggle />
          <FamilyButton />
        </div>
      </header>
      <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-8">
        <div>
          <Hero now={now} />
          <SinceChips now={now} />
          <QuickLog />
        </div>
        <div className="lg:-mt-7">
          <TodaySummary now={now} />
          <Recent now={now} />
        </div>
      </div>
    </>
  );
}
