"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { clampDisplay, formatDisplay, nudgeDisplay, snapDisplay, tickLabel, type MeasureSpec } from "@/lib/units";
import { cx } from "./cx";

const near = (v: number, m: number) => Math.abs(v / m - Math.round(v / m)) < 1e-6;
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Vertical measuring ruler, values growing upward like a filling bottle. Drag,
 * flick, scroll the wheel or use the arrow keys; native scroll snapping gives
 * iOS-style momentum and detents. When the starting value sits between grid
 * ticks (80 ml shown in fl oz = 2.7), that exact spot is an extra snap point,
 * so the ruler opens on the true value and can always return to it.
 *
 * All values are display units (see MeasureSpec).
 */
export function Ruler({
  spec,
  value,
  onChange,
  original,
  label,
  className,
}: {
  spec: MeasureSpec;
  value: number;
  onChange: (v: number) => void;
  /** The saved value, marked on the ruler and kept as a snap point even when off-grid. */
  original?: number;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [dragging, setDragging] = useState(false);
  /** Last value this ruler reported or scrolled to; parent changes that differ are scrolled to. */
  const shown = useRef(value);
  /** Programmatic scroll in flight: scroll events are ignored until it lands or the user takes over. */
  const target = useRef<number | null>(null);
  const positioned = useRef(false);
  const drag = useRef<{ y: number; top: number } | null>(null);
  /** Latest value including key presses not yet rendered, so fast repeats never drop a step. */
  const latest = useRef(value);

  const { gap, step, max } = spec;
  const count = Math.round((max - spec.min) / step);
  const pad = Math.max(0, height / 2 - gap / 2);
  const topFor = (v: number) => ((max - clampDisplay(spec, v)) / step) * gap;
  const orig = original === undefined ? undefined : clampDisplay(spec, original);

  const ticks = useMemo(
    () =>
      Array.from({ length: count + 1 }, (_, i) => {
        const v = Number((spec.max - i * spec.step).toFixed(9));
        return { v, kind: near(v, spec.major) ? "major" : near(v, spec.mid) ? "mid" : "minor" };
      }),
    [spec, count],
  );

  // Size is only known once the dialog is shown (it is display:none before showModal).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // First real layout: jump straight to the starting value.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || height === 0 || positioned.current) return;
    positioned.current = true;
    target.current = null;
    el.scrollTop = ((spec.max - clampDisplay(spec, shown.current)) / spec.step) * spec.gap;
  }, [height, spec]);

  // Value changed from outside (−/+ buttons, keys, reset): glide there.
  useEffect(() => {
    latest.current = value;
    const el = ref.current;
    if (!el || Math.abs(value - shown.current) < 1e-9) return;
    shown.current = value;
    if (!positioned.current) return;
    const top = ((spec.max - clampDisplay(spec, value)) / spec.step) * spec.gap;
    target.current = top;
    el.scrollTo({ top, behavior: reduceMotion() ? "auto" : "smooth" });
  }, [value, spec]);

  function valueAt(top: number): number {
    if (orig !== undefined && Math.abs(top - topFor(orig)) < 1) return orig;
    return snapDisplay(spec, max - (top / gap) * step);
  }

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    if (target.current !== null) {
      if (Math.abs(el.scrollTop - target.current) < 1) target.current = null;
      return;
    }
    const v = valueAt(el.scrollTop);
    if (Math.abs(v - shown.current) > 1e-9) {
      shown.current = v;
      latest.current = v;
      onChange(v);
    }
  }

  const userTakesOver = () => {
    target.current = null;
  };

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const value = latest.current;
    let next: number | null = null;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") next = nudgeDisplay(spec, value, 1, step);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") next = nudgeDisplay(spec, value, -1, step);
    else if (e.key === "PageUp") next = nudgeDisplay(spec, value, 1, spec.major);
    else if (e.key === "PageDown") next = nudgeDisplay(spec, value, -1, spec.major);
    else if (e.key === "Home") next = spec.min;
    else if (e.key === "End") next = spec.max;
    if (next === null) return;
    e.preventDefault();
    latest.current = next;
    onChange(next);
  }

  return (
    <div className={cx("relative", className)}>
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={spec.min}
        aria-valuemax={spec.max}
        aria-valuenow={Number(value.toFixed(4))}
        aria-valuetext={formatDisplay(spec, value)}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onWheel={userTakesOver}
        onTouchStart={userTakesOver}
        onPointerDown={(e) => {
          // Touch and pen scroll natively; a mouse drags the ruler like a finger would.
          if (e.pointerType !== "mouse" || e.button !== 0) return;
          userTakesOver();
          drag.current = { y: e.clientY, top: e.currentTarget.scrollTop };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dy = e.clientY - d.y;
          if (!dragging) {
            if (Math.abs(dy) < 3) return;
            setDragging(true);
          }
          e.currentTarget.scrollTop = d.top - dy;
        }}
        onPointerUp={() => {
          drag.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
        className={cx(
          "no-scrollbar h-full touch-pan-y overflow-y-scroll overscroll-contain rounded-[18px] outline-none select-none",
          "[mask-image:linear-gradient(to_bottom,transparent,#000_20%,#000_80%,transparent)]",
          "focus-visible:ring-2 focus-visible:ring-measure focus-visible:ring-offset-2 focus-visible:ring-offset-measure-bg",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
        style={{ scrollSnapType: dragging ? "none" : "y mandatory" }}
      >
        <div className="relative" style={{ paddingTop: pad, paddingBottom: pad }}>
          {ticks.map((t) => (
            <div
              key={t.v}
              className="flex items-center justify-end gap-4 pr-1"
              style={{ height: gap, scrollSnapAlign: "center" }}
              aria-hidden
            >
              {t.kind === "major" && (
                <span className="text-caption font-bold text-muted tabular">{tickLabel(spec, t.v)}</span>
              )}
              <span
                className={cx(
                  "h-[2px] rounded-full",
                  t.kind === "major" ? "w-11 bg-ink/55" : t.kind === "mid" ? "w-7 bg-ink/35" : "w-4 bg-ink/25",
                )}
              />
            </div>
          ))}
          {orig !== undefined && (
            // The saved value: a marker, and a snap point of its own when it is between ticks.
            <span
              aria-hidden
              className="absolute right-[3.25rem] size-2 -translate-y-1/2 rounded-full bg-measure/55"
              style={{ top: pad + topFor(orig) + gap / 2, scrollSnapAlign: "center" }}
            />
          )}
        </div>
      </div>
      {/* Centre indicator */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-end">
        <span className="size-0 border-y-[6px] border-r-[8px] border-y-transparent border-r-measure" />
        <span className="h-[4px] w-[3.1rem] rounded-full bg-measure shadow-[0_0_0_4px_var(--measure-tint)]" />
      </div>
    </div>
  );
}
