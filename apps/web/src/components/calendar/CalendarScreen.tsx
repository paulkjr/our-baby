"use client";

import "./calendar.css";
import { CalendarCheck2, List, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState, type TouchEvent } from "react";
import { Toggle } from "@/components/log/fields";
import { useLog } from "@/components/log/context";
import { PageHeader } from "@/components/shell/PageHeader";
import { useSessionSheet } from "@/components/sleep/SessionSheet";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Sheet } from "@/components/ui/Sheet";
import { CAL_VIEWS, calendarEntries, KIND_ORDER, selectionFor, type CalEntry, type CalKind, type CalView } from "@/lib/calendar";
import { useNow } from "@/lib/clock";
import { useData } from "@/lib/store";
import { HOUR, MIN, parseDayKey, startOfDay } from "@/lib/time";
import { ItemDetailSheet, ItemFormSheet, type FormTarget } from "./ItemSheets";
import { KIND_LABEL, KindDot, useCalendarPrefs } from "./parts";
import { PeriodStrip } from "./PeriodStrip";
import { DayView, MonthSheet, MonthView, WeekView, YearView } from "./views";

const VIEW_LABEL: Record<CalView, string> = { day: "Day", week: "Week", month: "Month", year: "Year" };
const KIND_HINT: Record<CalKind, string> = {
  plan: "Check-ups, vaccinations and reminders you add",
  sleep: "Naps and nights from the log",
  feed: "Bottles and breastfeeds from the log",
  diaper: "Changes from the log",
};
const roundUp30 = (t: number) => Math.ceil(t / (30 * MIN)) * 30 * MIN;

/**
 * The Okie calendar as a window: the period strip on top, the view scrolling inside the
 * body, the month's list as a sheet over the body's bottom, and the Day/Week/Month/Year
 * pill under it. The page itself doesn't scroll.
 */
export function CalendarScreen({ initialDay, initialView }: { initialDay: number | null; initialView: CalView | null }) {
  const { events, items } = useData();
  const log = useLog();
  const session = useSessionSheet();
  const now = useNow("minute");
  const today = startOfDay(now);
  const [prefs, setPrefs] = useCalendarPrefs();
  const [viewOverride, setViewOverride] = useState<CalView | null>(initialView);
  const view = viewOverride ?? prefs.view;
  const [sel, setSel] = useState(initialDay !== null ? initialDay : today);
  const [pickMs, setPickMs] = useState<number | null>(null);
  const [detail, setDetail] = useState<{ id: string; origin: { x: number; y: number } } | null>(null);
  const [form, setForm] = useState<FormTarget>(null);
  const [kindsOpen, setKindsOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // The body host's size drives the month sheet's heights and the roomy grid (Okie A:188, A:204).
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const hostH = size.h || 520;
  const peek = Math.max(150, Math.round(hostH * 0.3));
  const full = Math.max(peek + 90, hostH - 6);
  const roomy = size.w >= 520 && size.h >= 700;

  const all = calendarEntries(events, items, now);
  const entries = prefs.hidden.length ? all.filter((e) => !prefs.hidden.includes(e.kind)) : all;

  const setView = (v: CalView) => {
    setViewOverride(null);
    setPrefs({ view: v });
  };
  const goToday = () => {
    setSel(today);
    setPickMs(null);
  };
  const openDay = (d: number) => {
    setSel(d);
    setPickMs(null);
    setView("day");
  };
  const openEntry = (e: CalEntry, at: { x: number; y: number }) => {
    if (e.source.type === "item") setDetail({ id: e.source.item.id, origin: at });
    else if (e.source.event.type === "sleep") session.open(e.source.event.id);
    else log.edit(e.source.event.id);
  };
  const newStart = () => {
    if (view === "day" && pickMs !== null && startOfDay(pickMs) === sel) return pickMs;
    return sel === today ? roundUp30(now) : roundUp30(sel + 9 * HOUR);
  };

  // A sideways swipe on the body switches the view (Day ↔ Week ↔ Month ↔ Year), as in the Okie calendar.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    touch.current = (e.target as HTMLElement).closest("[data-noswipe]") ? null : { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) <= 50 || Math.abs(dx) <= 1.5 * Math.abs(dy)) return;
    const i = CAL_VIEWS.indexOf(view) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < CAL_VIEWS.length) setView(CAL_VIEWS[i]);
  };

  let content;
  if (view === "month") content = <MonthView entries={entries} sel={sel} today={today} roomy={roomy} onSelect={setSel} onOpenDay={openDay} />;
  else if (view === "week") content = <WeekView entries={entries} sel={sel} today={today} now={now} onOpen={openEntry} />;
  else if (view === "day")
    content = <DayView entries={entries} day={sel} today={today} now={now} pickMs={pickMs} onPick={setPickMs} onOpen={openEntry} />;
  else
    content = (
      <YearView
        entries={entries}
        sel={sel}
        onMonth={(m) => {
          setSel(selectionFor("month", m, today));
          setView("month");
        }}
      />
    );

  const shownKinds = KIND_ORDER.length - prefs.hidden.length;
  return (
    <>
      <div className="okcal">
        <PageHeader
          eyebrow="Plans and the log"
          title="Calendar"
          actions={
            <>
              <Button
                variant="secondary"
                size="icon"
                aria-label={`Calendars, ${shownKinds} of ${KIND_ORDER.length} shown`}
                onClick={() => setKindsOpen(true)}
                className="relative"
              >
                <List className="size-5" />
                {shownKinds < KIND_ORDER.length && <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-today" />}
              </Button>
              <Button variant="secondary" size="icon" aria-label="Go to today" onClick={goToday}>
                <CalendarCheck2 className="size-5" />
              </Button>
              <Button size="icon" aria-label="New plan" onClick={() => setForm({ mode: "new", start: newStart() })}>
                <Plus className="size-6" strokeWidth={2.25} />
              </Button>
            </>
          }
        />

        <div className="cal-frame">
          <PeriodStrip
            view={view}
            anchor={sel}
            now={now}
            onPick={(start) => {
              setSel(view === "day" ? start : selectionFor(view, start, today));
              setPickMs(null);
            }}
          />

          <div ref={host} className="cal-host" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            {/* A new view starts at the top (Okie showTab); the month leaves room for its sheet. */}
            <div key={view} className="cal-body" style={view === "month" ? { paddingBottom: peek + 14 } : undefined}>
              {content}
            </div>
            {view === "month" && (
              <MonthSheet
                entries={entries}
                sel={sel}
                today={today}
                now={now}
                peek={peek}
                full={full}
                open={sheetOpen}
                onOpenChange={setSheetOpen}
                onOpen={openEntry}
              />
            )}
          </div>

          <div role="tablist" aria-label="Calendar view" className="dt-bar">
            {CAL_VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={v === view}
                // Tapping the view you're on goes back to today (Okie A:77).
                onClick={() => (v === view ? goToday() : setView(v))}
                className={cx("dt-tab press", v === view && "on")}
              >
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <Sheet open={kindsOpen} onClose={() => setKindsOpen(false)} title="Calendars" subtitle="Choose what the calendar shows.">
        <div className="flex flex-col gap-2">
          {KIND_ORDER.map((k) => {
            const on = !prefs.hidden.includes(k);
            return (
              <Toggle
                key={k}
                checked={on}
                onChange={(v) => setPrefs({ hidden: v ? prefs.hidden.filter((h) => h !== k) : [...prefs.hidden, k] })}
                label={KIND_LABEL[k]}
                description={KIND_HINT[k]}
                icon={<KindDot kind={k} className="size-[26px] shadow-[inset_0_0_0_2px_rgb(255_255_255/0.4)]" />}
              />
            );
          })}
        </div>
      </Sheet>
      <ItemDetailSheet
        id={detail?.id ?? null}
        origin={detail?.origin ?? null}
        onClose={() => setDetail(null)}
        onEdit={(id) => {
          setDetail(null);
          setForm({ mode: "edit", id });
        }}
      />
      <ItemFormSheet target={form} onClose={() => setForm(null)} onSaved={(d) => setSel(d)} />
    </>
  );
}

/** Reads ?day=YYYY-MM-DD&view= (links from elsewhere) and starts the calendar there. */
export function CalendarRoute() {
  const q = useSearchParams();
  const v = q.get("view");
  return (
    <CalendarScreen
      key={q.toString()}
      initialDay={parseDayKey(q.get("day"))}
      initialView={CAL_VIEWS.includes(v as CalView) ? (v as CalView) : null}
    />
  );
}
