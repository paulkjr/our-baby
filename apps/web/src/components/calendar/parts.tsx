"use client";

import { useCallback, useState, type CSSProperties, type MouseEvent } from "react";
import { cx } from "@/components/ui/cx";
import { CAL_VIEWS, KIND_ORDER, type AgendaDay, type CalEntry, type CalKind, type CalView } from "@/lib/calendar";
import { eventDetail, eventTitle } from "@/lib/events";
import { useUnits } from "@/lib/store";
import type { CalendarItemKind } from "@/lib/types";
import type { Units } from "@/lib/units";

export const KIND_LABEL: Record<CalKind, string> = { plan: "Plans", sleep: "Sleep", feed: "Feeds", diaper: "Diapers" };
export const KIND_COLOR: Record<CalKind, string> = {
  plan: "var(--cal-plan)",
  sleep: "var(--cal-sleep)",
  feed: "var(--cal-feed)",
  diaper: "var(--cal-diaper)",
};
export const ITEM_KIND_LABEL: Record<CalendarItemKind, string> = { appointment: "Appointment", vaccination: "Vaccination", other: "Other" };

export type OpenEntry = (e: CalEntry, at: { x: number; y: number }) => void;

/** Where a tap happened, so a sheet can grow from that row. */
export const pointOf = (ev: MouseEvent<HTMLElement>) => {
  const r = ev.currentTarget.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

export function entryTitle(e: CalEntry): string {
  return e.source.type === "event" ? eventTitle(e.source.event) : e.source.item.title || "Untitled";
}

export function entryDetail(e: CalEntry, now: number, u: Units): string {
  if (e.source.type === "event") return eventDetail(e.source.event, now, u);
  const i = e.source.item;
  return [i.location, ITEM_KIND_LABEL[i.kind]].filter(Boolean).join(" · ");
}

export function KindDot({ kind, className }: { kind: CalKind; className?: string }) {
  return <i aria-hidden className={cx("block shrink-0 rounded-full", className ?? "size-2")} style={{ background: KIND_COLOR[kind] }} />;
}

/** The entry's colour for the card's CSS (`--ec`). */
export const ecStyle = (kind: CalKind) => ({ "--ec": KIND_COLOR[kind] }) as CSSProperties;

/** One calendar row (Okie .ag-ev): dot | time | title + detail. */
export function EntryRow({ e, now, onOpen, dayStart }: { e: CalEntry; now: number; onOpen: OpenEntry; dayStart?: number }) {
  const u = useUnits();
  const time = e.allDay ? "All day" : u.time(e.start);
  const title = entryTitle(e);
  // Shown on a later day than it began (a night across midnight): say so.
  const from = !e.allDay && dayStart !== undefined && e.start < dayStart ? `From ${new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(e.start)}` : "";
  const detail = [from, entryDetail(e, now, u)].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={(ev) => onOpen(e, pointOf(ev))}
      aria-label={`${title}, ${time}${detail ? `, ${detail}` : ""}. Open`}
      className="ag-ev focus-visible:outline-offset-[-2px]"
      style={ecStyle(e.kind)}
    >
      <i />
      <span className="ag-t">{time}</span>
      <span className="ag-m">
        <b>{title}</b>
        {detail && <small>{detail}</small>}
      </span>
    </button>
  );
}

/** A day in a list (Okie .ag-day): date column, then its rows or "No events". Today's number is red, earlier days dim. */
export function AgendaDayBlock({ d, today, now, onOpen }: { d: AgendaDay; today: number; now: number; onOpen: OpenEntry }) {
  const date = new Date(d.day);
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date).replace(/\.$/, "");
  return (
    <div className={cx("ag-day", d.day === today ? "today" : d.day < today && "past")}>
      <div className="ag-dl">
        <span>{weekday}</span>
        <b>{date.getDate()}</b>
      </div>
      <div className="ag-rows">
        {d.entries.length === 0 ? (
          <div className="ag-none">No events</div>
        ) : (
          d.entries.map((e) => <EntryRow key={e.key} e={e} now={now} onOpen={onOpen} dayStart={d.day} />)
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- remembered choices

const PREFS_KEY = "our-baby:calendar:v1";

interface CalPrefs {
  view: CalView;
  hidden: CalKind[];
}

function readPrefs(): CalPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<CalPrefs>;
    return {
      view: CAL_VIEWS.includes(raw.view as CalView) ? (raw.view as CalView) : "week",
      hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((k): k is CalKind => KIND_ORDER.includes(k as CalKind)) : [],
    };
  } catch {
    return { view: "week", hidden: [] };
  }
}

/** The last view and the hidden colour groups, kept on this device. Only used after hydration. */
export function useCalendarPrefs() {
  const [prefs, setPrefs] = useState<CalPrefs>(readPrefs);
  const update = useCallback((patch: Partial<CalPrefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* private mode: the choice just isn't remembered */
      }
      return next;
    });
  }, []);
  return [prefs, update] as const;
}
