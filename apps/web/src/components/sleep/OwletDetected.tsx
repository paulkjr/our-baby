"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { MoonIcon, NapIcon } from "@/components/art/icons";
import { useFeedback } from "@/components/log/forms";
import { Button } from "@/components/ui/Button";
import { IconBadge } from "@/components/ui/StatTile";
import { Duration } from "@/components/ui/Value";
import { inferSleepKind } from "@/lib/events";
import { fetchOwletSleep, useOwletDemo } from "@/lib/owlet/client";
import type { DemoKind } from "@/lib/owlet/demo";
import { unloggedPeriods } from "@/lib/owlet/match";
import { STATUS_LABEL } from "@/lib/owlet/status";
import type { OwletSleep } from "@/lib/owlet/types";
import { actions, useData, useUnits } from "@/lib/store";
import { addDays, formatDuration, HOUR, MIN, ms, weekdayShort } from "@/lib/time";
import { RETENTION_MS } from "./SessionSheet";

/**
 * Sleep the sock saw on this day that nobody logged. Shown as a suggestion only:
 * it is never counted until a parent adds it, and test data can never be added.
 */
export function OwletDetected({ day, now }: { day: number; now: number }) {
  const { events } = useData();
  const u = useUnits();
  const fb = useFeedback();
  const dayEnd = addDays(day, 1);
  const tooOld = now - dayEnd > RETENTION_MS;
  // Today is asked again every 5 minutes; past days once.
  const tick = dayEnd > now ? Math.floor(now / (5 * MIN)) : 0;
  const demo = useOwletDemo();
  const [res, setRes] = useState<{ key: string; demo: DemoKind | null; data: OwletSleep } | null>(null);
  const key = `${day}:${tick}`;

  useEffect(() => {
    if (tooOld) return;
    let live = true;
    // From noon the day before, so a night that began last evening is seen whole.
    fetchOwletSleep(day - 12 * HOUR, Math.min(dayEnd, Date.now())).then((data) => {
      if (live) setRes({ key, demo, data });
    });
    return () => {
      live = false;
    };
  }, [day, dayEnd, key, tooOld, demo]);

  if (tooOld) return null;
  // Never show the demo's sleep once it is off, or real sleep while it is on.
  const data = res && res.demo === demo ? res.data : undefined;
  if (!data) return null;

  const quiet = (text: string) => <p className="mt-6 text-center text-micro text-muted">{text}</p>;
  const who = data.demo ? "Owlet demo" : "Owlet";
  if (data.status !== "ok") {
    return quiet(`${who}: ${STATUS_LABEL[data.status]}. Sleep the sock notices but nobody logged will be offered here.`);
  }
  if (!data.available) return quiet(`${who}: no sleep-state sensor, so the sock can't suggest sleep.`);

  const periods = unloggedPeriods(data.periods, events, now).filter((p) => ms(p.end) > day && ms(p.start) < dayEnd);
  if (periods.length === 0) return quiet(`${who} saw no sleep missing from the log on this day.`);

  return (
    <section aria-labelledby="owlet-detected" className="mt-7">
      <h2 id="owlet-detected" className="font-display text-headline text-ink">
        Detected by Owlet
      </h2>
      <p className="mt-1 mb-3 text-caption text-muted">
        The sock noticed sleep that isn&apos;t in the log. It isn&apos;t counted until you add it.
      </p>
      {data.fixture && (
        <p role="note" className="mb-3 rounded-[14px] border-2 border-dashed border-warning bg-feed-tint px-4 py-2.5 text-caption font-extrabold text-ink">
          {data.demo ? "Owlet demo, made-up sleep." : "Test data, not real readings."} It can&apos;t be added to the log.
        </p>
      )}
      <ul className="divide-y divide-line/60 overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-line/50 night:ring-line">
        {periods.map((p) => {
          const start = ms(p.start);
          const end = ms(p.end);
          const kind = inferSleepKind(start);
          const range = `${start < day ? `${weekdayShort(start)} ` : ""}${u.time(start)} – ${u.time(end)}`;
          return (
            <li key={p.start} className="flex items-center gap-3 px-4 py-3">
              <IconBadge tone="sleep">{kind === "night" ? <MoonIcon className="size-5" /> : <NapIcon className="size-5" />}</IconBadge>
              <span className="min-w-0 flex-1">
                <span className="block text-callout font-extrabold text-ink">
                  <Duration ms={end - start} /> <span className="font-bold text-muted">{kind === "night" ? "night sleep" : "nap"}</span>
                </span>
                <span className="block truncate text-caption text-muted tabular">
                  {range}
                  {p.awakeMs >= MIN && ` · ${formatDuration(p.awakeMs)} awake`}
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={data.fixture}
                icon={<Plus className="size-4" />}
                aria-label={`Add ${kind === "night" ? "night sleep" : "nap"} ${range} to the log`}
                onClick={() => {
                  const id = actions.logOwletSleep(start, end, kind);
                  fb.logged(`${kind === "night" ? "Night sleep" : "Nap"} added from Owlet`, id);
                }}
              >
                Add
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
