"use client";

import { Clock } from "lucide-react";
import { useId, useRef } from "react";
import { useNow } from "@/lib/clock";
import { useUnits } from "@/lib/store";
import { formatDayLabel, fromLocalInputValue, MIN, startOfDay, toLocalInputValue } from "@/lib/time";
import { cx } from "./cx";

/**
 * Date + time picker that never allows the future. The visible row opens the
 * native picker; nudge chips cover the common "a few minutes ago" case.
 */
export function TimeField({
  label,
  value,
  onChange,
  min,
  nudges = [-10, -1, 1, 10],
  allowNow = true,
  allowFuture = false,
}: {
  label: string;
  value: number;
  onChange: (t: number) => void;
  min?: number;
  nudges?: number[];
  allowNow?: boolean;
  /** Opt-in for planned things (calendar): no "not after now" limit. */
  allowFuture?: boolean;
}) {
  const u = useUnits();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const now = useNow("minute"); // values are whole minutes, so "now" is the current minute
  const clamp = (t: number) => Math.min(allowFuture ? Infinity : now, Math.max(min ?? -Infinity, Math.floor(t / MIN) * MIN));
  const day = formatDayLabel(startOfDay(value), startOfDay(now));

  return (
    <div>
      <label htmlFor={id} className="eyebrow">
        {label}
      </label>
      <div className="relative mt-2">
        <div
          className="flex h-14 items-center gap-3 rounded-btn bg-sunk px-4 text-ink ring-1 ring-inset ring-transparent focus-within:ring-primary night:bg-raised"
          aria-hidden
        >
          <Clock className="size-5 text-muted" strokeWidth={2} />
          <span className="text-headline font-bold">
            {day}, <span className="tabular">{u.time(value)}</span>
          </span>
          <span className="ml-auto text-caption font-bold text-primary">Change</span>
        </div>
        <input
          ref={input}
          id={id}
          type="datetime-local"
          value={toLocalInputValue(value)}
          max={allowFuture ? undefined : toLocalInputValue(now)}
          min={min !== undefined ? toLocalInputValue(min) : undefined}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker?.();
            } catch {
              // Some browsers only allow showPicker for trusted taps; the native control still works.
            }
          }}
          onChange={(e) => {
            const t = fromLocalInputValue(e.target.value);
            if (t !== null) onChange(clamp(t));
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="mt-2 flex gap-1.5">
        {nudges.map((m) => {
          const next = clamp(value + m * MIN);
          return (
            <button
              key={m}
              type="button"
              disabled={next === value}
              onClick={() => onChange(next)}
              className="press h-9 flex-1 rounded-[10px] bg-sunk text-caption font-bold text-ink tabular hover:bg-line/70 disabled:opacity-35 night:bg-raised"
              aria-label={`${m > 0 ? "Later" : "Earlier"} by ${Math.abs(m)} minute${Math.abs(m) === 1 ? "" : "s"}`}
            >
              {m > 0 ? `+${m}` : `−${Math.abs(m)}`}m
            </button>
          );
        })}
        {allowNow && (
          <button
            type="button"
            onClick={() => onChange(clamp(Date.now()))}
            disabled={min !== undefined && min > now}
            className={cx(
              "press h-9 flex-1 rounded-[10px] text-caption font-bold",
              value === now ? "bg-ink text-bg night:bg-primary night:text-on-primary" : "bg-sunk text-ink hover:bg-line/70 night:bg-raised",
            )}
          >
            Now
          </button>
        )}
      </div>
    </div>
  );
}
