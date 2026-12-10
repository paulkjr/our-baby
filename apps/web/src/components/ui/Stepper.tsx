"use client";

import { Minus, Plus, Ruler } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cx } from "./cx";

const clean = (v: number) => Number(v.toFixed(9));

/**
 * Large numeric stepper. Press and hold −/+ to repeat; −/+ land on the step grid
 * (2.7 → 3.0 with a 0.5 step). The number can always be typed (any value, e.g.
 * 83 ml); `onValueClick` adds a "Ruler" button that opens a dedicated picker.
 */
export function Stepper({
  value,
  onChange,
  step = 10,
  min = 0,
  max = 500,
  unit,
  label,
  presets,
  decimals = 0,
  format = (v) => String(v),
  onValueClick,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit: string;
  label: string;
  presets?: number[];
  /** Decimals accepted when typing. */
  decimals?: number;
  format?: (v: number) => string;
  /** Adds a "Ruler" button next to the label (e.g. to open a ruler picker). */
  onValueClick?: () => void;
}) {
  const id = useId();
  const valueRef = useRef(value);
  const timers = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({});
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const clamp = (v: number) => Math.min(max, Math.max(min, v));

  function bump(dir: 1 | -1) {
    const k = valueRef.current / step;
    const next = clamp(clean((dir > 0 ? Math.floor(k + 1e-7) + 1 : Math.ceil(k - 1e-7) - 1) * step));
    if (next === valueRef.current) return;
    valueRef.current = next;
    onChange(next);
  }
  function stop() {
    clearTimeout(timers.current.t);
    clearInterval(timers.current.i);
  }
  function start(dir: 1 | -1) {
    stop();
    bump(dir);
    timers.current.t = setTimeout(() => {
      timers.current.i = setInterval(() => bump(dir), 75);
    }, 380);
  }
  useEffect(() => stop, []);

  const btn =
    "press grid size-14 place-items-center rounded-full bg-sunk text-ink hover:bg-line/70 disabled:opacity-35 night:bg-raised";

  return (
    <div>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <label htmlFor={id} className="eyebrow">
          {label}
        </label>
        {onValueClick && (
          <button
            type="button"
            onClick={onValueClick}
            className="press -my-2.5 -mr-2 inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-caption font-extrabold text-measure hover:bg-measure-tint/60"
          >
            <Ruler className="size-4" strokeWidth={2.25} aria-hidden />
            Ruler
          </button>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label={`Decrease by ${step} ${unit}`}
          className={btn}
          disabled={value <= min}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            start(-1);
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
          onClick={(e) => {
            if (e.detail === 0) bump(-1);
          }}
        >
          <Minus className="size-6" strokeWidth={2.25} />
        </button>
        <div className="flex min-w-0 flex-1 items-baseline justify-center gap-1.5">
          <input
            id={id}
            inputMode={decimals > 0 ? "decimal" : "numeric"}
            pattern={decimals > 0 ? "[0-9]*[.,]?[0-9]*" : "[0-9]*"}
            aria-describedby={`${id}-unit`}
            value={draft ?? format(value)}
            onFocus={(e) => {
              setDraft(format(value));
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const raw = e.target.value.replace(",", ".");
              setDraft(decimals > 0 ? raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 6) : raw.replace(/[^0-9]/g, "").slice(0, 4));
            }}
            onBlur={() => {
              const parsed = Number.parseFloat(draft ?? "");
              if (!Number.isNaN(parsed)) onChange(clamp(Number(parsed.toFixed(decimals))));
              setDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            className={cx(
              "tabular font-display bg-transparent text-center text-display-xl text-ink outline-none",
              decimals > 0 ? "w-[4.4ch]" : "w-[3.6ch]",
            )}
          />
          <span id={`${id}-unit`} className="text-headline font-bold text-muted">
            {unit}
          </span>
        </div>
        <button
          type="button"
          aria-label={`Increase by ${step} ${unit}`}
          className={btn}
          disabled={value >= max}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            start(1);
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
          onClick={(e) => {
            if (e.detail === 0) bump(1);
          }}
        >
          <Plus className="size-6" strokeWidth={2.25} />
        </button>
      </div>
      {presets && (
        <div className="mt-3 grid grid-cols-4 gap-2">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={Math.abs(p - value) < 1e-9}
              onClick={() => onChange(clamp(p))}
              className={cx(
                "press h-10 rounded-[12px] text-caption font-bold tabular",
                Math.abs(p - value) < 1e-9 ? "bg-ink text-bg night:bg-primary night:text-on-primary" : "bg-sunk text-ink hover:bg-line/70",
              )}
            >
              {format(p)} {unit}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
