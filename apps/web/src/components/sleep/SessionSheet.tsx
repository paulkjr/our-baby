"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { MoonIcon, NapIcon } from "@/components/art/icons";
import { useLog } from "@/components/log/context";
import { Attribution } from "@/components/log/fields";
import { num } from "@/components/owlet/format";
import { OwletStatusPill, TestDataBanner } from "@/components/owlet/StatusPill";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Sheet } from "@/components/ui/Sheet";
import { IconBadge } from "@/components/ui/StatTile";
import { Duration } from "@/components/ui/Value";
import { useNow } from "@/lib/clock";
import { endOf } from "@/lib/events";
import { fetchOwletVitals, useOwletDemo } from "@/lib/owlet/client";
import type { DemoKind } from "@/lib/owlet/demo";
import type { OwletVitals } from "@/lib/owlet/types";
import { actions, useAppState, useUnits } from "@/lib/store";
import { DAY, formatLongDate, MIN, ms } from "@/lib/time";
import type { BabyEvent, SessionMonitoring, SleepEvent } from "@/lib/types";
import { Sparkline } from "./Sparkline";

/** Home Assistant keeps raw readings about this long (recorder default). */
export const RETENTION_MS = 10 * DAY;
/** HA history can lag a little; a summary is saved only once the session is this old. */
const SETTLE_MS = 5 * MIN;

const SessionContext = createContext<{ open: (id: string) => void }>({ open: () => {} });
export const useSessionSheet = () => useContext(SessionContext);

export const SOURCE_LABEL: Record<BabyEvent["source"], string> = {
  timer: "Timer",
  manual: "Manual",
  owlet: "Owlet",
  demo: "Demo",
};

export function SourceBadge({ source }: { source: BabyEvent["source"] }) {
  return (
    <span
      className={cx(
        "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-micro font-extrabold",
        source === "owlet" ? "bg-sleep-tint text-sleep" : "bg-sunk text-muted",
      )}
    >
      {SOURCE_LABEL[source]}
    </span>
  );
}

/** A summary worth saving: real (not test) data, a finished non-demo session, actual samples. */
export function monitoringToSave(e: SleepEvent, v: OwletVitals, now: number): SessionMonitoring | null {
  if (v.fixture || v.status !== "ok" || e.source === "demo" || e.endAt === null) return null;
  if (now - ms(e.endAt) < SETTLE_MS) return null;
  if (!v.heartRate && !v.spo2) return null;
  const r = (s: OwletVitals["heartRate"]) => (s ? { avg: Math.round(s.avg * 10) / 10, min: s.min, max: s.max } : null);
  return { source: "owlet", savedAt: new Date(now).toISOString(), coverage: Math.round(v.coverage * 100) / 100, heartRate: r(v.heartRate), spo2: r(v.spo2) };
}

function VitalBox({ label, stats, unit, digits = 0 }: { label: string; stats: { avg: number; min: number; max: number } | null; unit: string; digits?: number }) {
  return (
    <div className="rounded-[14px] bg-sunk/70 p-3">
      <p className="eyebrow">{label}</p>
      <p className="font-display mt-1 text-title text-ink tabular">
        {num(stats?.avg ?? null, digits)}
        <span className="ml-1 text-[0.6em] font-bold text-muted">{unit}</span>
      </p>
      <p className="text-caption text-muted tabular">
        {stats ? `${num(stats.min, digits)}–${num(stats.max, digits)} range` : "no readings"}
      </p>
    </div>
  );
}

function OwletSection({ e, now }: { e: SleepEvent; now: number }) {
  const end = endOf(e, now);
  const start = ms(e.startAt);
  const inRetention = now - end < RETENTION_MS;
  const demo = useOwletDemo();
  // Kept with the demo it was asked for, so turning the demo on or off never shows the other's readings.
  const [got, setGot] = useState<{ demo: DemoKind | null; v: OwletVitals } | null>(null);
  const v = got && got.demo === demo ? got.v : null;
  const loading = inRetention && !v;

  useEffect(() => {
    if (!inRetention) return;
    let alive = true;
    fetchOwletVitals(start, Math.max(start + MIN, end)).then((res) => {
      if (!alive) return;
      setGot({ demo, v: res });
      const save = monitoringToSave(e, res, Date.now());
      if (save) actions.attachMonitoring(e.id, save);
    });
    return () => {
      alive = false;
    };
    // Refetch when the session's times or the demo change; `e` itself changes when a summary is saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.id, start, e.endAt, inRetention, demo]);

  const saved = e.monitoring;
  const fetchedHasData = v?.status === "ok" && (v.heartRate || v.spo2);
  const stats = fetchedHasData ? { hr: v!.heartRate, o2: v!.spo2, coverage: v!.coverage } : saved ? { hr: saved.heartRate, o2: saved.spo2, coverage: saved.coverage } : null;

  let message: ReactNode = null;
  if (loading) message = "Asking Home Assistant…";
  else if (!stats) {
    if (!inRetention) message = "Home Assistant keeps readings for about 10 days, and none were saved for this sleep.";
    else if (v && v.status !== "ok")
      message = (
        <>
          <span className="mb-2 flex">
            <OwletStatusPill status={v.status} />
          </span>
          {v.detail}{" "}
          <Link href="/sleep/live" className="font-bold text-primary underline-offset-2 hover:underline">
            Live tab
          </Link>
        </>
      );
    else message = "The sock sent no readings during this sleep.";
  }

  return (
    <section aria-labelledby="owlet-session" className="mt-6">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 id="owlet-session" className="text-headline font-extrabold text-ink">
          Owlet readings
        </h3>
        <span className="text-micro font-bold text-muted">Informational, not medical</span>
      </div>
      {v?.fixture && <TestDataBanner />}
      {message ? (
        <p className="rounded-[14px] bg-sunk/70 p-3 text-caption text-muted">{message}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <VitalBox label="Heart rate · avg" stats={stats!.hr} unit="bpm" />
            <VitalBox label="SpO₂ · avg" stats={stats!.o2} unit="%" />
          </div>
          {fetchedHasData && v!.heartRateSeries.length > 0 && (
            <div className="mt-3 rounded-[14px] bg-sunk/70 p-3">
              <p className="eyebrow mb-2">Heart rate during this sleep</p>
              <Sparkline points={v!.heartRateSeries} label="Heart rate during this sleep" unit="bpm" />
            </div>
          )}
          <p className="mt-2 text-caption text-muted">
            Readings cover {Math.round(stats!.coverage * 100)}% of this sleep.
            {!fetchedHasData && saved && ` Saved from Owlet ${formatLongDate(ms(saved.savedAt))}.`}
            {fetchedHasData && e.source === "demo" && " Not saved on demo entries."}
          </p>
        </>
      )}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-caption font-bold text-muted">{label}</dt>
      <dd className="text-right text-callout font-bold text-ink">{children}</dd>
    </div>
  );
}

function SessionBody({ e }: { e: SleepEvent }) {
  const u = useUnits();
  const now = useNow("minute");
  const start = ms(e.startAt);
  const end = endOf(e, now);
  const sameDay = new Date(start).toDateString() === new Date(end).toDateString();
  return (
    <div>
      <div className="flex items-center gap-3">
        <IconBadge tone="sleep" size="lg">
          {e.detail.kind === "night" ? <MoonIcon className="size-7" /> : <NapIcon className="size-7" />}
        </IconBadge>
        <div>
          <p className="font-display text-display-xl leading-none text-ink">
            <Duration ms={end - start} />
          </p>
          <p className="mt-1 text-caption text-muted">
            {u.time(start)} – {e.endAt ? u.time(end) : "now"}
            {e.endAt === null && " · sleeping now"}
          </p>
        </div>
      </div>
      <dl className="mt-4 divide-y divide-line/60 border-y border-line/60">
        <Row label="Type">{e.detail.kind === "night" ? "Night sleep" : "Nap"}</Row>
        <Row label="Start">
          {formatLongDate(start)} · {u.time(start)}
        </Row>
        <Row label="End">
          {e.endAt ? (
            <>
              {!sameDay && `${formatLongDate(end)} · `}
              {u.time(end)}
            </>
          ) : (
            "Still asleep"
          )}
        </Row>
        <Row label="Source">
          <SourceBadge source={e.source} />
        </Row>
        <Row label="Recorded">
          <span className="text-caption">
            <Attribution e={e} />
          </span>
        </Row>
        {e.note && <Row label="Note">{e.note}</Row>}
      </dl>
      <OwletSection e={e} now={now} />
    </div>
  );
}

interface OpenState {
  id: string;
  nonce: number;
  open: boolean;
}

/** Owns the session detail sheet; any screen opens it with useSessionSheet().open(id). */
export function SessionSheetProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  const log = useLog();
  const [s, setS] = useState<OpenState | null>(null);
  const open = useCallback((id: string) => setS((p) => ({ id, nonce: (p?.nonce ?? 0) + 1, open: true })), []);
  const close = useCallback(() => setS((p) => (p ? { ...p, open: false } : p)), []);
  const api = useMemo(() => ({ open }), [open]);
  const e = s && state ? state.events.find((x) => x.id === s.id) : undefined;
  const sleep = e?.type === "sleep" ? e : undefined;
  // A deleted session closes the sheet (it stays mounted for the exit animation).
  const isOpen = !!s?.open && !!sleep && sleep.deletedAt === null;

  return (
    <SessionContext.Provider value={api}>
      {children}
      {sleep && (
        <Sheet
          key={s!.nonce}
          open={isOpen}
          onClose={close}
          title={sleep.detail.kind === "night" ? "Night sleep" : "Nap"}
          subtitle={formatLongDate(ms(sleep.startAt))}
          footer={
            <Button
              size="lg"
              block
              variant="secondary"
              icon={<Pencil className="size-5" />}
              onClick={() => {
                close();
                log.edit(sleep.id);
              }}
            >
              Edit or delete
            </Button>
          }
        >
          <SessionBody e={sleep} />
        </Sheet>
      )}
    </SessionContext.Provider>
  );
}
