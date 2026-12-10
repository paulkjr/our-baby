"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/components/ui/cx";
import { periodStart, periodStrip, STRIP_SPAN, type CalView } from "@/lib/calendar";

/** Ignore our own glides for this long (Okie: stripAuto). */
const GLIDE_MS = 700;
/** The strip follows the finger once it rests this long. */
const SETTLE_MS = 170;

/**
 * Where a period rests: its left edge at the middle of the strip, with the periods before
 * it showing on the left. That is how the card's strip sits on the user's iPad and Mac
 * (their screenshots). On a narrow strip it moves left so the label ends before the
 * right-hand fade.
 */
function restLeft(strip: HTMLElement, item: HTMLElement) {
  const w = strip.clientWidth;
  const x = Math.max(2, Math.min(w * 0.5, w * 0.8 - item.offsetWidth));
  return Math.max(0, item.offsetLeft - x);
}

function glide(strip: HTMLElement, left: number) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  strip.scrollTo({ left, behavior: reduce ? "auto" : "smooth" });
}

/**
 * The Okie calendar's header strip: periods in a row that scrolls sideways. Scrolling picks
 * the period that comes to rest at the reading spot once the finger rests; tapping picks that
 * period. A dot marks the period with today.
 */
export function PeriodStrip({ view, anchor, now, onPick }: { view: CalView; anchor: number; now: number; onPick: (start: number) => void }) {
  const [before, after] = STRIP_SPAN[view];
  const [win, setWin] = useState(() => ({ view, base: periodStart(view, anchor) }));
  // Re-centre the window when the view changes or the shown period nears either end.
  let base = win.base;
  if (win.view !== view) {
    base = periodStart(view, anchor);
    setWin({ view, base });
  }
  const items = periodStrip(view, base, anchor, now, before, after);
  const activeIdx = items.findIndex((i) => i.active);
  if (win.view === view && (activeIdx < 8 || activeIdx > items.length - 9)) {
    base = periodStart(view, anchor);
    setWin({ view, base });
  }

  const [preview, setPreview] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const autoUntil = useRef(0);
  const userAt = useRef(0);
  const settle = useRef<number | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const jumpKey = `${view}:${base}`;
  const lastJump = useRef<string | null>(null);
  const activeStart = activeIdx >= 0 ? items[activeIdx].start : null;

  // Settle the shown period: jump after a rebuild, glide otherwise (not while the finger is on it).
  useLayoutEffect(() => {
    const el = ref.current;
    const btn = el?.querySelector<HTMLElement>(`[data-start="${activeStart}"]`);
    if (!el || !btn) return;
    const left = restLeft(el, btn);
    autoUntil.current = Date.now() + GLIDE_MS;
    if (lastJump.current !== jumpKey) {
      lastJump.current = jumpKey;
      el.scrollLeft = left;
      el.style.setProperty("--ml", el.scrollLeft > 4 ? "26px" : "0px");
    } else if (Date.now() - userAt.current > 400) {
      glide(el, left);
    }
    setPreview(null);
  }, [activeStart, jumpKey]);

  const activeRef = useRef(activeStart);
  useEffect(() => {
    activeRef.current = activeStart;
  }, [activeStart]);

  // When the strip changes width (rotating the iPad, resizing the window), put the shown
  // period back at its spot right away.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      const btn = el.querySelector<HTMLElement>(`[data-start="${activeRef.current}"]`);
      if (!btn) return;
      autoUntil.current = Date.now() + GLIDE_MS;
      el.scrollLeft = restLeft(el, btn);
      el.style.setProperty("--ml", el.scrollLeft > 4 ? "26px" : "0px");
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(settle.current);
      if (frame.current) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    // The left edge fades once anything has scrolled out on that side (Okie: 26 px).
    el.style.setProperty("--ml", el.scrollLeft > 4 ? "26px" : "0px");
    if (Date.now() < autoUntil.current) return; // a glide of ours, not the finger
    userAt.current = Date.now();
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      // The period whose resting place is nearest to where the strip is now is the one being picked.
      let best: HTMLElement | null = null;
      let bestD = Infinity;
      for (const b of el.querySelectorAll<HTMLElement>("[data-start]")) {
        const d = Math.abs(restLeft(el, b) - el.scrollLeft);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      if (!best) return;
      const picked = best;
      const start = Number(picked.dataset.start);
      setPreview(start);
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        // The finger rested: the picked period glides to its spot and the calendar follows it.
        autoUntil.current = Date.now() + GLIDE_MS;
        glide(el, restLeft(el, picked));
        if (start !== activeStart) onPick(start);
        else setPreview(null);
      }, SETTLE_MS);
    });
  };

  const shown = preview ?? activeStart;
  return (
    <div className="cal-nav">
      <div ref={ref} role="tablist" aria-label="Periods" data-noswipe onScroll={onScroll} className="cal-strip">
        {items.map((it) => {
          const on = it.start === shown;
          return (
            <button
              key={it.start}
              type="button"
              role="tab"
              aria-selected={it.active}
              data-start={it.start}
              onClick={() => {
                if (Date.now() - userAt.current < 250) return;
                onPick(it.start);
              }}
              className={cx("cs", on && "on", it.today && "today")}
            >
              {it.label}
              {on && it.sub && <span>{it.sub}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
