"use client";

import { SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { BothIcon, DirtyIcon, WetIcon } from "@/components/art/icons";
import { useLog } from "@/components/log/context";
import { EventList } from "@/components/log/EventRow";
import { useFeedback } from "@/components/log/forms";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { nowMinute, useNow } from "@/lib/clock";
import { DIAPER_LABEL, eventDetail } from "@/lib/events";
import { dayStats, eventsOnDay, lastWhere } from "@/lib/stats";
import { actions, useData, useUnits } from "@/lib/store";
import { dayKey, formatAgo, formatLongDate, ms, startOfDay } from "@/lib/time";
import type { DiaperKind } from "@/lib/types";
import { ChartCard, MiniStat, Section, weekData } from "./shared";

const KINDS: { kind: DiaperKind; label: string; icon: ReactNode }[] = [
  { kind: "wet", label: "Wet", icon: <WetIcon className="size-8" /> },
  { kind: "dirty", label: "Dirty", icon: <DirtyIcon className="size-8" /> },
  { kind: "both", label: "Both", icon: <BothIcon className="size-8" /> },
];

export function DiaperScreen() {
  const u = useUnits();
  const { events } = useData();
  const now = useNow("minute");
  const log = useLog();
  const fb = useFeedback();
  const today = startOfDay(now);
  const s = dayStats(events, today, now);
  const router = useRouter();
  /** The journal on that day, showing diapers only. */
  const history = (day: number) => `/journal?day=${dayKey(day)}&filter=diaper`;
  const last = lastWhere(events, now, (e) => e.type === "diaper");
  const todays = eventsOnDay(events, today).filter((e) => e.type === "diaper");

  function quickLog(kind: DiaperKind) {
    const id = actions.logDiaper(nowMinute(), kind);
    fb.logged(`${DIAPER_LABEL[kind]} diaper logged`, id);
  }

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now)} title="Diapers" />
      <div className="lg:grid lg:grid-cols-2 lg:gap-8">
        <div>
          <Card className="p-5">
            <p className="eyebrow">Last change</p>
            {last ? (
              <>
                <p className="font-display mt-1 text-display text-ink tabular">{formatAgo(now - ms(last.startAt))}</p>
                <p className="mt-0.5 text-caption text-muted">
                  {eventDetail(last, now, u)} · {u.time(ms(last.startAt))}
                </p>
              </>
            ) : (
              <p className="font-display mt-1 text-title text-ink">No changes logged yet</p>
            )}
            <p className="mt-5 text-callout font-bold text-ink">One tap to log a change now</p>
            <div className="mt-2.5 grid grid-cols-3 gap-3">
              {KINDS.map((k) => (
                <button
                  key={k.kind}
                  type="button"
                  onClick={() => quickLog(k.kind)}
                  className="press flex h-28 flex-col items-center justify-center gap-2 rounded-card bg-diaper-tint text-callout font-extrabold text-ink hover:brightness-[0.98]"
                >
                  <span className="text-diaper">{k.icon}</span>
                  {k.label}
                </button>
              ))}
            </div>
            <Button
              variant="ghost"
              block
              className="mt-2"
              icon={<SlidersHorizontal className="size-4.5" />}
              onClick={() => log.open("diaper")}
            >
              Add with details or a different time
            </Button>
          </Card>
          <Section title="Today" id="diaper-today">
            <div className="grid grid-cols-3 gap-2.5">
              <MiniStat label="Changes" value={s.diapers} href={history(today)} actionLabel={`Changes today: ${s.diapers}. Show today's changes`} />
              <MiniStat label="Wet" value={s.wet} href={history(today)} actionLabel={`Wet today: ${s.wet}. Show today's changes`} />
              <MiniStat label="Dirty" value={s.dirty} href={history(today)} actionLabel={`Dirty today: ${s.dirty}. Show today's changes`} />
            </div>
            <p className="mt-2 text-caption text-muted">&ldquo;Both&rdquo; counts as wet and dirty.</p>
          </Section>
        </div>
        <div>
          <Section title="Last 7 days" id="diaper-week">
            <ChartCard
              title="Changes per day"
              note="Wet only, and any change with a dirty diaper. Tap a day to see it."
              series={[
                { key: "wet", label: "Wet only", color: "var(--chart-wet)" },
                { key: "dirty", label: "Dirty or both", color: "var(--chart-dirty)" },
              ]}
              data={weekData(events, now, today, (d) => ({ wet: d.wetOnly, dirty: d.dirtyOrBoth }))}
              format={(v) => `${Math.round(v)}`}
              tickStep={4}
              onSelect={(d) => router.push(history(Number(d.key)))}
            />
          </Section>
          <Section title="Today's changes" id="diaper-list">
            <EventList
              events={todays}
              now={now}
              empty={<EmptyState title="No changes yet today">Tap Wet, Dirty or Both above when you change one.</EmptyState>}
            />
          </Section>
        </div>
      </div>
    </>
  );
}
