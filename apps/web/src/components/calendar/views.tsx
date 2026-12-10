"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cx } from "@/components/ui/cx";
import {
  agendaDays,
  dayDots,
  daysWithEntries,
  entriesOnDay,
  HOUR_PX,
  layoutColumns,
  monthGrid,
  periodDays,
  stepPeriod,
  yearStart,
  type CalEntry,
} from "@/lib/calendar";
import { useUnits } from "@/lib/store";
import { addDays, addMonths, HOUR, MIN, startOfMonth, startOfWeek } from "@/lib/time";
import { AgendaDayBlock, ecStyle, entryTitle, KIND_COLOR, pointOf, type OpenEntry } from "./parts";

const longDate = (t: number) => new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(t);

// ---------------------------------------------------------------- month

/**
 * Okie month grid (drawMonth): 6 × 7 days from Monday, straight on the window, today as a
 * filled circle, up to 3 dots. "Roomy" (wide and tall host) gets taller rows and short day names.
 */
export function MonthView({
  entries,
  sel,
  today,
  roomy,
  onSelect,
  onOpenDay,
}: {
  entries: CalEntry[];
  sel: number;
  today: number;
  roomy: boolean;
  onSelect: (day: number) => void;
  onOpenDay: (day: number) => void;
}) {
  const month = startOfMonth(sel);
  const days = monthGrid(month);
  const fmtHead = new Intl.DateTimeFormat(undefined, { weekday: roomy ? "short" : "narrow" });
  return (
    <div className={cx("mg", roomy && "roomy")} aria-label="Month">
      {days.slice(0, 7).map((d) => (
        <div key={d} className="mgh" aria-hidden>
          {fmtHead.format(d).replace(/\.$/, "")}
        </div>
      ))}
      {days.map((d) => {
        const list = entriesOnDay(entries, d);
        const out = d < month || d >= addMonths(month, 1);
        const isSel = d === sel;
        return (
          <button
            key={d}
            type="button"
            aria-pressed={isSel}
            aria-label={`${longDate(d)}${list.length ? `, ${list.length} ${list.length === 1 ? "entry" : "entries"}` : ""}`}
            // Okie pick(): another month's day jumps there; a second tap on the picked day opens it.
            onClick={() => (isSel && !out ? onOpenDay(d) : onSelect(d))}
            className={cx("mgc", out && "out", d === today && "today", isSel && "sel")}
          >
            <span className="mgd">{new Date(d).getDate()}</span>
            <span className="mgdots" aria-hidden>
              {dayDots(list).map((k) => (
                <i key={k} style={ecStyle(k)} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The sheet over the bottom of the month (Okie mountSheet): the picked day, then only the
 * following days that have something. Drag the handle up for more and down for less; a tap
 * on it opens or closes it; a flick goes the way it was flicked.
 */
export function MonthSheet({
  entries,
  sel,
  today,
  now,
  peek,
  full,
  open,
  onOpenChange,
  onOpen,
}: {
  entries: CalEntry[];
  sel: number;
  today: number;
  now: number;
  peek: number;
  full: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpen: OpenEntry;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; h: number; t: number; moved: boolean } | null>(null);
  const [dragH, setDragH] = useState<number | null>(null);
  const days = agendaDays(entries, sel, 45, 60);

  // A new day picked while the sheet is down starts its list at the top.
  useEffect(() => {
    if (!open && list.current) list.current.scrollTop = 0;
  }, [sel, open]);

  const settle = (o: boolean) => {
    setDragH(null);
    onOpenChange(o);
    if (!o && list.current) list.current.scrollTop = 0;
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    const h = sheet.current?.offsetHeight ?? peek;
    drag.current = { y: e.clientY, h, t: Date.now(), moved: false };
    setDragH(h);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* no capture */
    }
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.y;
    if (Math.abs(dy) > 4) d.moved = true;
    setDragH(Math.max(peek * 0.7, Math.min(full, d.h - dy)));
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const dy = e.clientY - d.y;
    const quick = Date.now() - d.t < 280 && Math.abs(dy) > 24;
    if (!d.moved) return settle(!open); // a tap on the line opens or closes it
    const h = sheet.current?.offsetHeight ?? peek;
    settle(quick ? dy < 0 : h > (peek + full) / 2); // a flick goes the way it went, a slow drag to the nearer end
  };

  return (
    <div ref={sheet} className={cx("cal-sheet", open && "open", dragH !== null && "drag")} style={{ height: dragH ?? (open ? full : peek) }}>
      <div
        role="button"
        tabIndex={0}
        aria-label="Event list"
        aria-expanded={open}
        data-noswipe
        className="cal-grab"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            settle(!open);
          } else if (e.key === "ArrowUp") settle(true);
          else if (e.key === "ArrowDown") settle(false);
        }}
      >
        <i />
      </div>
      <div ref={list} className="cal-sheet-list">
        {days.map((d) => (
          <AgendaDayBlock key={d.day} d={d} today={today} now={now} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- week

/** Okie drawWeek: the week is the day list, all seven days from Monday, today marked, earlier days dimmed. */
export function WeekView({ entries, sel, today, now, onOpen }: { entries: CalEntry[]; sel: number; today: number; now: number; onOpen: OpenEntry }) {
  const days = periodDays(entries, startOfWeek(sel), 7);
  return (
    <div className="cal-agenda">
      {days.map((d) => (
        <AgendaDayBlock key={d.day} d={d} today={today} now={now} onOpen={onOpen} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- day

const GRID_H = 24 * HOUR_PX;
const LABEL_W = 48;

/**
 * Okie drawDay: all-day chips on top, then 24 hour rows of 52 px with entries placed by time
 * (side by side when they overlap) and a red line with a time pill. Tap the grid or drag the
 * pill to pick a time for "New". The window's body (.cal-body) is the scroller.
 */
export function DayView({
  entries,
  day,
  today,
  now,
  pickMs,
  onPick,
  onOpen,
}: {
  entries: CalEntry[];
  day: number;
  today: number;
  now: number;
  pickMs: number | null;
  onPick: (t: number | null) => void;
  onOpen: OpenEntry;
}) {
  const u = useUnits();
  const list = entriesOnDay(entries, day);
  const allDay = list.filter((e) => e.allDay);
  const timed = list.filter((e) => !e.allDay);
  const cols = layoutColumns(timed, day);
  const grid = useRef<HTMLDivElement>(null);
  const dayEnd = addDays(day, 1);
  const pickOnDay = pickMs !== null && pickMs >= day && pickMs < dayEnd ? pickMs : null;
  const lineAt = pickOnDay ?? (day === today ? now : null);
  const [drag, setDrag] = useState(false);

  // Open at an hour before now today, else at 7:00 (Okie A:276).
  useEffect(() => {
    const el = grid.current?.closest<HTMLElement>(".cal-body");
    if (!el) return;
    const h = day === today ? Math.max(0, new Date(Date.now()).getHours() - 1) : 7;
    el.scrollTop = h * HOUR_PX;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the day changes
  }, [day]);

  const hourLabel = (h: number) => {
    const t = new Date(day).setHours(h, 0, 0, 0);
    return u.prefs.time === "24h" ? `${String(h).padStart(2, "0")}:00` : new Intl.DateTimeFormat(undefined, { hour: "numeric", hourCycle: "h12" }).format(t);
  };
  const yToTime = (clientY: number) => {
    const r = grid.current!.getBoundingClientRect();
    const mins = Math.round(((clientY - r.top) / HOUR_PX) * 12) * 5; // 5-minute steps
    return Math.min(dayEnd - 5 * MIN, Math.max(day, new Date(day).setHours(0, mins, 0, 0)));
  };
  const top = (t: number) => ((t - day) / HOUR) * HOUR_PX;

  return (
    <>
      {allDay.map((e) => (
        <button key={e.key} type="button" onClick={(ev) => onOpen(e, pointOf(ev))} className="ev" style={ecStyle(e.kind)}>
          <i />
          <span className="evx">
            <b>{entryTitle(e)}</b>
          </span>
        </button>
      ))}
      {list.length === 0 && <div className="note-l">No events</div>}
      <div
        ref={grid}
        className="dg"
        style={{ height: GRID_H }}
        onClick={(ev) => {
          if (!(ev.target as HTMLElement).closest(".dge,.dgpill")) onPick(yToTime(ev.clientY));
        }}
      >
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} aria-hidden className="dgl" style={{ top: h * HOUR_PX }}>
            <span>{hourLabel(h)}</span>
          </div>
        ))}
        {timed.map((e) => {
          const s = Math.max(e.start, day);
          const end = Math.min(e.end, dayEnd);
          const c = cols.get(e.key) ?? { col: 0, cols: 1 };
          const running = e.source.type === "event" && e.source.event.endAt === null;
          const range = running ? `${u.time(e.start)} – now` : e.end > e.start ? `${u.time(e.start)} – ${u.time(e.end)}` : u.time(e.start);
          const style = {
            top: top(s),
            height: Math.max(24, ((end - s) / HOUR) * HOUR_PX - 2),
            left: `calc(${LABEL_W}px + (100% - ${LABEL_W + 4}px) * ${c.col / c.cols})`,
            width: `calc((100% - ${LABEL_W + 4}px) / ${c.cols} - 3px)`,
            "--ec": KIND_COLOR[e.kind],
          } as CSSProperties;
          return (
            <button key={e.key} type="button" onClick={(ev) => onOpen(e, pointOf(ev))} aria-label={`${entryTitle(e)}, ${range}. Open`} className="dge" style={style}>
              <b>{entryTitle(e)}</b>
              <span>{range}</span>
            </button>
          );
        })}
        {lineAt !== null && (
          <>
            <div aria-hidden className="dgnow" style={{ top: top(lineAt) }} />
            <button
              type="button"
              aria-label={`Picked time ${u.time(lineAt)}. Drag to change, or tap the grid`}
              onPointerDown={(ev) => {
                ev.currentTarget.setPointerCapture(ev.pointerId);
                setDrag(true);
              }}
              onPointerMove={(ev) => {
                if (!drag) return;
                const t = yToTime(ev.clientY);
                if (t !== pickOnDay) onPick(t);
              }}
              onPointerUp={() => setDrag(false)}
              onPointerCancel={() => setDrag(false)}
              onKeyDown={(ev) => {
                if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
                ev.preventDefault();
                onPick(ev.key === "ArrowUp" ? Math.max(day, lineAt - 5 * MIN) : Math.min(dayEnd - 5 * MIN, lineAt + 5 * MIN));
              }}
              className={cx("dgpill", drag && "drag")}
              style={{ top: top(lineAt) }}
            >
              {u.time(lineAt)}
            </button>
          </>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- year

/**
 * Okie drawYear: twelve mini-months; a day with something on gets the filled red square.
 * Here that is a day with a plan; a day with only log entries gets a faint tint.
 */
export function YearView({ entries, sel, onMonth }: { entries: CalEntry[]; sel: number; onMonth: (monthStart: number) => void }) {
  const y0 = yearStart(sel);
  const y1 = stepPeriod("year", y0, 1);
  const plans = daysWithEntries(entries, y0, y1, ["plan"]);
  const logged = daysWithEntries(entries, y0, y1, ["sleep", "feed", "diaper"]);
  const fmtMonth = new Intl.DateTimeFormat(undefined, { month: "long" });
  return (
    <div className="yr">
      {Array.from({ length: 12 }, (_, m) => {
        const ms0 = addMonths(y0, m);
        const grid = monthGrid(ms0);
        const next = addMonths(ms0, 1);
        const count = grid.filter((d) => d >= ms0 && d < next && plans.has(d)).length;
        return (
          <button
            key={ms0}
            type="button"
            onClick={() => onMonth(ms0)}
            aria-label={`${fmtMonth.format(ms0)}${count ? `, ${count} ${count === 1 ? "day" : "days"} with plans` : ""}. Open month`}
            className="ym"
          >
            <span className="ymt">{fmtMonth.format(ms0)}</span>
            <span aria-hidden className="ymg">
              {grid.map((d) => {
                const out = d < ms0 || d >= next;
                return (
                  <i key={d} className={cx(out ? "out" : plans.has(d) ? "has" : logged.has(d) && "log")}>
                    {out ? "" : new Date(d).getDate()}
                  </i>
                );
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}
