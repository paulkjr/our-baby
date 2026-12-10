"use client";

import { cx } from "@/components/ui/cx";
import { formatDuration } from "@/lib/time";
import type { TimelineSegment } from "@/lib/sleep-analytics";
import { useUnits } from "@/lib/store";
import { addDays, atTime } from "@/lib/time";
import { useSessionSheet } from "./SessionSheet";

/**
 * One day as a 24-hour strip with each sleep as a block (night and nap colours,
 * named in the legend above). Every block opens that session.
 */
export function DayStrip({
  dayStart,
  segments,
  now,
  ticks = true,
  height = "h-7",
  label,
}: {
  dayStart: number;
  segments: TimelineSegment[];
  now: number;
  ticks?: boolean;
  height?: string;
  label: string;
}) {
  const u = useUnits();
  const sheet = useSessionSheet();
  const len = addDays(dayStart, 1) - dayStart;
  const nowFrac = now > dayStart && now < dayStart + len ? (now - dayStart) / len : null;
  return (
    <div>
      <div role="group" aria-label={label} className={cx("relative overflow-hidden rounded-[8px] bg-sunk", height)}>
        {[0.25, 0.5, 0.75].map((f) => (
          <span key={f} aria-hidden className="absolute inset-y-0 w-px bg-chart-grid" style={{ left: `${f * 100}%` }} />
        ))}
        {segments.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => sheet.open(s.id)}
            aria-label={`${s.kind === "night" ? "Night sleep" : "Nap"}, ${u.time(s.from)} to ${s.running ? "now" : u.time(s.to)}, ${formatDuration(s.to - s.from)}`}
            className={cx(
              "press absolute inset-y-0.5 min-w-[6px] rounded-[5px] shadow-[0_0_0_1.5px_var(--surface)] hover:brightness-110 focus-visible:outline-offset-1",
              s.running && "pulse-dot",
            )}
            style={{
              left: `${s.startFrac * 100}%`,
              width: `${(s.endFrac - s.startFrac) * 100}%`,
              background: s.kind === "night" ? "var(--chart-night)" : "var(--chart-nap)",
              color: s.kind === "night" ? "var(--chart-night)" : "var(--chart-nap)",
            }}
          />
        ))}
        {nowFrac !== null && (
          <span aria-hidden className="absolute inset-y-0 w-0.5 rounded-full bg-ink/70" style={{ left: `${nowFrac * 100}%` }} />
        )}
      </div>
      {ticks && (
        <div className="relative mt-1 h-4 text-micro text-muted tabular" aria-hidden>
          {[0, 6, 12, 18].map((h) => (
            <span key={h} className={cx("absolute", h > 0 && "-translate-x-1/2")} style={{ left: `${(h / 24) * 100}%` }}>
              {u.time(atTime(dayStart, h)).replace(":00", "")}
            </span>
          ))}
          <span className="absolute right-0">{u.time(atTime(dayStart, 0)).replace(":00", "")}</span>
        </div>
      )}
    </div>
  );
}

/** Legend for night / nap colours (identity is never colour alone: blocks have labels). */
export function SleepLegend({ className }: { className?: string }) {
  return (
    <div className={cx("flex gap-4 text-caption text-muted", className)} aria-hidden>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-[3px] bg-[var(--chart-night)]" />
        Night
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-[3px] bg-[var(--chart-nap)]" />
        Naps
      </span>
    </div>
  );
}
