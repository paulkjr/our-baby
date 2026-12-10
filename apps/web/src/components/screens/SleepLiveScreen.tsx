"use client";

import { BatteryCharging, BatteryMedium, Radio, RefreshCw, Thermometer } from "lucide-react";
import type { ReactNode } from "react";
import { BigReading, DISCLAIMER, Freshness, OwletSetupHelp } from "@/components/owlet/OwletCards";
import { DASH, humanizeState, num, remainingText } from "@/components/owlet/format";
import { OwletStatusPill, TestDataBanner } from "@/components/owlet/StatusPill";
import { PageHeader } from "@/components/shell/PageHeader";
import { SleepTabs } from "@/components/sleep/SleepTabs";
import { useSessionSheet } from "@/components/sleep/SessionSheet";
import { Card } from "@/components/ui/Card";
import { cx } from "@/components/ui/cx";
import { useNow } from "@/lib/clock";
import { endOf, runningOf } from "@/lib/events";
import { refreshOwletLive, useOwletLive } from "@/lib/owlet/client";
import { NEEDS_SETUP } from "@/lib/owlet/status";
import type { OwletLive, OwletReading } from "@/lib/owlet/types";
import { lastWhere } from "@/lib/stats";
import { useData, useUnits } from "@/lib/store";
import { formatDuration, formatLongDate, ms } from "@/lib/time";
import { Section } from "./shared";

const EMPTY: OwletReading = { value: null, unit: null, at: null };

function Tile({ label, value, sub, icon, muted }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; muted?: boolean }) {
  return (
    <div className="rounded-card bg-surface p-4 shadow-card ring-1 ring-line/50 night:ring-line">
      <p className="eyebrow flex items-center justify-between gap-2">
        {label}
        {icon && <span className="text-muted">{icon}</span>}
      </p>
      <p className={cx("font-display mt-1.5 text-title tabular", muted ? "text-muted" : "text-ink")}>{value}</p>
      {sub && <p className="mt-0.5 text-caption text-muted">{sub}</p>}
    </div>
  );
}

function withUnit(r: OwletReading, digits = 0, fallbackUnit?: string) {
  if (r.value === null) return DASH;
  const unit = r.unit ?? fallbackUnit;
  return (
    <>
      {num(r.value, digits)}
      {unit && <span className="ml-1 text-[0.6em] font-bold text-muted">{unit}</span>}
    </>
  );
}

/** Signal bars from dBm, the way the HA card scales them (-95 … -35). */
function signalBars(dbm: number | null) {
  if (dbm === null) return 0;
  return Math.max(0, Math.min(4, Math.round(((dbm + 95) / 60) * 4)));
}

function sockText(d: OwletLive): string {
  if (d.charging) return "On the base, charging";
  if (d.sockOff === true) return "Not on the foot";
  if (d.sockOff === false) return "On the foot";
  return DASH;
}

/** What the log says right now: kept visibly apart from the sensor's view. */
function FromTheLog() {
  const { events } = useData();
  const u = useUnits();
  const now = useNow("minute");
  const sheet = useSessionSheet();
  const running = runningOf(events, "sleep");
  const last = lastWhere(events, now, (e) => e.type === "sleep" && e.endAt !== null);
  return (
    <Card className="p-4">
      <p className="eyebrow">From your log · recorded by you</p>
      {running ? (
        <button type="button" onClick={() => sheet.open(running.id)} className="press mt-1.5 block w-full rounded-[12px] text-left hover:bg-sunk/60">
          <span className="block text-headline font-extrabold text-ink">
            {running.detail.kind === "night" ? "Night sleep" : "Napping"} since {u.time(ms(running.startAt))}
          </span>
          <span className="text-caption text-muted">{formatDuration(now - ms(running.startAt))} so far · timer running</span>
        </button>
      ) : (
        <div className="mt-1.5">
          <p className="text-headline font-extrabold text-ink">Awake</p>
          <p className="text-caption text-muted">
            {last ? `Last sleep ended ${u.time(endOf(last, now))}, ${formatLongDate(endOf(last, now))}` : "No sleep logged yet"}
          </p>
        </div>
      )}
      <p className="mt-3 text-micro text-muted">The log counts toward totals. Owlet readings never do.</p>
    </Card>
  );
}

export function SleepLiveScreen() {
  const { data, loading } = useOwletLive();
  const now = useNow("minute");
  const d = data;
  const bars = signalBars(d?.signal.value ?? null);
  const remaining = d ? remainingText(d.batteryRemaining) : null;

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now)} title="Sleep" below={<SleepTabs />} />
      {d?.fixture && <TestDataBanner controls />}
      <div className="lg:grid lg:grid-cols-2 lg:gap-8">
        <div>
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">Owlet Smart Sock · via Home Assistant</p>
                <div className="mt-2 flex">
                  <OwletStatusPill status={d?.status ?? null} loading={loading} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => void refreshOwletLive()}
                aria-label="Check again now"
                className="press grid size-11 shrink-0 place-items-center rounded-full bg-sunk text-muted hover:text-ink night:bg-raised"
              >
                <RefreshCw className={cx("size-5", loading && "animate-spin")} />
              </button>
            </div>
            <p className="mt-3 text-callout text-ink">{d ? d.detail : "Asking Our Baby's server…"}</p>
            {d && (
              <p className="mt-1">
                <Freshness data={d} />
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line/60 pt-4">
              <BigReading label="Heart rate" r={d?.heartRate ?? EMPTY} unit="bpm" />
              <BigReading label="SpO₂" r={d?.spo2 ?? EMPTY} unit="%" />
            </div>
            <p className="mt-3 text-caption text-muted">
              {d && d.heartRate.value === null && d.status !== "not-configured"
                ? "Readings appear here while the sock is worn. -- means no current reading."
                : "Updates every 15 seconds while this page is open."}
            </p>
          </Card>

          <Section title="Sensors" id="owlet-sensors">
            <div className="grid grid-cols-2 gap-2.5">
              <Tile label="SpO₂ · 10 min avg" value={withUnit(d?.spo2Avg10 ?? EMPTY, 0, "%")} />
              <Tile
                label="Skin temp"
                icon={<Thermometer className="size-4" />}
                value={withUnit(d?.skinTemp ?? EMPTY, 1)}
                sub={d?.skinTemp.value !== null && !d?.skinTemp.unit ? "unit not reported" : undefined}
              />
              <Tile
                label="Movement"
                value={d?.movementAvailable ? withUnit(d.movement, 0) : DASH}
                muted={!d?.movementAvailable}
                sub={d && d.entityCount > 0 && !d.movementAvailable ? "Sensor off in Home Assistant" : undefined}
              />
              <Tile label="Sleep state" value={humanizeState(d?.sleepState ?? null)} sub="as the sock reports it" />
            </div>
          </Section>
        </div>

        <div>
          <Section title="Device" id="owlet-device">
            <div className="grid grid-cols-2 gap-2.5">
              <Tile
                label="Battery"
                icon={d?.charging ? <BatteryCharging className="size-4" /> : <BatteryMedium className="size-4" />}
                value={withUnit(d?.battery ?? EMPTY, 0, "%")}
                sub={d?.charging ? "Charging" : (remaining ?? undefined)}
              />
              <Tile
                label="Signal"
                icon={<Radio className="size-4" />}
                value={
                  d?.signal.value != null ? (
                    <span className="inline-flex items-end gap-2">
                      <span className="flex items-end gap-0.5" aria-hidden>
                        {[1, 2, 3, 4].map((b) => (
                          <span key={b} className={cx("w-1.5 rounded-[2px]", b <= bars ? "bg-ink" : "bg-line")} style={{ height: 5 + b * 4 }} />
                        ))}
                      </span>
                      <span className="text-[0.75em]">{withUnit(d.signal, 0)}</span>
                    </span>
                  ) : (
                    DASH
                  )
                }
              />
              <Tile label="Sock" value={<span className="text-headline">{d ? sockText(d) : DASH}</span>} />
              <Tile
                label="Base station"
                value={<span className="text-headline">{d?.baseOn === true ? "On" : d?.baseOn === false ? "Off" : DASH}</span>}
                sub={d && d.alerts.length > 0 ? `Owlet reports: ${d.alerts.join(", ")}` : undefined}
              />
            </div>
          </Section>

          <Section title="Right now in the log" id="owlet-log">
            <FromTheLog />
          </Section>

          {d && NEEDS_SETUP.has(d.status) && (
            <div className="mt-7">
              <OwletSetupHelp data={d} />
            </div>
          )}
          <p className="mt-6 text-caption text-muted">{DISCLAIMER}</p>
        </div>
      </div>
    </>
  );
}
