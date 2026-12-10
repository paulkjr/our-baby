"use client";

import { Clock, MapPin, NotebookText, Pencil, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ErrorText, FormStack, NoteField, SheetFooter, Toggle } from "@/components/log/fields";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import { TimeField } from "@/components/ui/TimeField";
import { useToast } from "@/components/ui/Toast";
import { actions, useData, useUnits } from "@/lib/store";
import { addDays, dayKey, HOUR, ms, parseDayKey, startOfDay } from "@/lib/time";
import type { CalendarItem, CalendarItemKind } from "@/lib/types";
import { ITEM_KIND_LABEL, KindDot } from "./parts";

const fmtDate = (t: number) => new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(t);

/** When an item happens, in words: "Tue, Dec 8, 2026 · 10:00 AM – 11:00 AM" / "Dec 9 – Dec 10 · All day". */
export function itemWhen(i: CalendarItem, time: (t: number) => string): string {
  const s = ms(i.startAt);
  if (i.allDay) {
    const last = i.endAt ? addDays(startOfDay(ms(i.endAt)), -1) : startOfDay(s);
    return last > startOfDay(s) ? `${fmtDate(s)} – ${fmtDate(last)} · All day` : `${fmtDate(s)} · All day`;
  }
  const e = i.endAt ? ms(i.endAt) : null;
  if (e === null || e === s) return `${fmtDate(s)} · ${time(s)}`;
  return startOfDay(e) === startOfDay(s) ? `${fmtDate(s)} · ${time(s)} – ${time(e)}` : `${fmtDate(s)} ${time(s)} – ${fmtDate(e)} ${time(e)}`;
}

/** Okie event detail: when, where, note, then Edit / Delete (with Undo). */
export function ItemDetailSheet({
  id,
  origin,
  onClose,
  onEdit,
}: {
  id: string | null;
  origin: { x: number; y: number } | null;
  onClose: () => void;
  onEdit: (id: string) => void;
}) {
  const { items, parents } = useData();
  const u = useUnits();
  const toast = useToast();
  const name = (pid: string) => parents.find((p) => p.id === pid)?.name ?? "someone";
  const item = items.find((i) => i.id === id && i.deletedAt === null) ?? null;
  // Keep the last item on screen while the sheet animates closed.
  const [kept, setKept] = useState<CalendarItem | null>(item);
  if (item && item !== kept) setKept(item);
  const shown = item ?? kept;
  return (
    <Sheet open={item !== null} onClose={onClose} origin={origin} title={shown?.title || "Untitled"} subtitle={shown ? ITEM_KIND_LABEL[shown.kind] : undefined}>
      {shown && (
        <div className="flex flex-col gap-4 pb-1">
          <ul className="flex flex-col gap-3.5">
            <li className="flex gap-3.5">
              <Clock className="mt-0.5 size-5 shrink-0 text-muted" />
              <span className="text-callout font-bold text-ink">{itemWhen(shown, u.time)}</span>
            </li>
            {shown.location && (
              <li className="flex gap-3.5">
                <MapPin className="mt-0.5 size-5 shrink-0 text-muted" />
                <span className="text-callout text-ink">{shown.location}</span>
              </li>
            )}
            {shown.note && (
              <li className="flex gap-3.5">
                <NotebookText className="mt-0.5 size-5 shrink-0 text-muted" />
                <span className="text-callout whitespace-pre-line text-ink">{shown.note}</span>
              </li>
            )}
            <li className="flex items-center gap-3.5">
              <span className="grid size-5 place-items-center">
                <KindDot kind="plan" className="size-3" />
              </span>
              <span className="text-caption text-muted">
                Plans · added by {name(shown.createdBy)}
                {shown.version > 1 && shown.updatedBy !== shown.createdBy && ` · edited by ${name(shown.updatedBy)}`}
              </span>
            </li>
          </ul>
          <div className="flex gap-3 pt-1">
            <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => onEdit(shown.id)} className="flex-1">
              Edit
            </Button>
            <Button
              variant="danger"
              icon={<Trash2 className="size-4" />}
              onClick={() => {
                actions.removeItem(shown.id);
                onClose();
                toast({ message: `Deleted “${shown.title || "Untitled"}”`, action: { label: "Undo", icon: "undo", onClick: () => actions.restoreItem(shown.id) } });
              }}
              className="flex-1"
            >
              Delete
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

const QUICK: { title: string; kind: CalendarItemKind }[] = [
  { title: "Check-up", kind: "appointment" },
  { title: "Vaccination", kind: "vaccination" },
  { title: "Weigh-in", kind: "appointment" },
  { title: "Doctor", kind: "appointment" },
  { title: "Reminder", kind: "other" },
];

export type FormTarget = { mode: "new"; start: number } | { mode: "edit"; id: string } | null;

/** New / edit form for a planned item (Okie's event form, minus calendars and repeats). */
export function ItemFormSheet({ target, onClose, onSaved }: { target: FormTarget; onClose: () => void; onSaved: (startDay: number) => void }) {
  const { items } = useData();
  const key = target ? (target.mode === "new" ? `new:${target.start}` : `edit:${target.id}`) : "closed";
  const editing = target?.mode === "edit" ? (items.find((i) => i.id === target.id) ?? null) : null;
  return (
    <Sheet open={target !== null} onClose={onClose} title={editing ? "Edit plan" : "New plan"}>
      {target && <ItemForm key={key} target={target} editing={editing} onClose={onClose} onSaved={onSaved} />}
    </Sheet>
  );
}

function ItemForm({ target, editing, onClose, onSaved }: { target: NonNullable<FormTarget>; editing: CalendarItem | null; onClose: () => void; onSaved: (startDay: number) => void }) {
  const toast = useToast();
  const titleRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const locId = useId();
  const [opened] = useState(() => Date.now());
  const s0 = editing ? ms(editing.startAt) : target.mode === "new" ? target.start : opened;
  const [title, setTitle] = useState(editing?.title ?? "");
  const [kind, setKind] = useState<CalendarItemKind>(editing?.kind ?? "appointment");
  const [allDay, setAllDay] = useState(editing?.allDay ?? false);
  const [start, setStart] = useState(s0);
  const [end, setEnd] = useState(() => {
    if (!editing) return s0 + HOUR;
    if (editing.allDay) return editing.endAt ? addDays(startOfDay(ms(editing.endAt)), -1) : startOfDay(s0);
    return editing.endAt ? ms(editing.endAt) : s0 + HOUR;
  });
  const [location, setLocation] = useState(editing?.location ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const t = title.trim();
    if (!t) {
      setError("Give it a name.");
      titleRef.current?.focus();
      return;
    }
    let startAt: number;
    let endAt: number | null;
    if (allDay) {
      startAt = startOfDay(start);
      const lastDay = Math.max(startOfDay(end), startAt);
      endAt = addDays(lastDay, 1);
    } else {
      startAt = start;
      endAt = end > start ? end : start + HOUR;
    }
    const input = { kind, title: t, startAt, endAt, allDay, location: location.trim(), note: note.trim() };
    if (editing) {
      actions.updateItem(editing.id, { ...input, startAt: new Date(startAt).toISOString(), endAt: endAt === null ? null : new Date(endAt).toISOString() });
      toast({ message: "Plan saved" });
    } else {
      actions.addItem(input);
      toast({ message: `${t} added to the calendar` });
    }
    onSaved(startOfDay(startAt));
    onClose();
  };

  return (
    <FormStack>
      <div>
        <label htmlFor={titleId} className="eyebrow">
          What
        </label>
        <input
          ref={titleRef}
          id={titleId}
          value={title}
          maxLength={80}
          onChange={(e) => {
            setTitle(e.target.value);
            setError(null);
          }}
          placeholder="Check-up, vaccination…"
          className="mt-2 block h-12 w-full rounded-btn bg-sunk px-4 text-body text-ink outline-none ring-1 ring-inset ring-transparent placeholder:text-muted/80 focus:ring-primary night:bg-raised"
        />
        <div className="no-scrollbar -mx-5 mt-2.5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Quick names">
          {QUICK.map((q) => (
            <Chip
              key={q.title}
              selected={title === q.title}
              onClick={() => {
                setTitle(q.title);
                setKind(q.kind);
                setError(null);
              }}
            >
              {q.title}
            </Chip>
          ))}
        </div>
      </div>
      {error && <ErrorText>{error}</ErrorText>}
      <Segmented
        label="Kind"
        value={kind}
        onChange={setKind}
        options={[
          { value: "appointment", label: "Appointment" },
          { value: "vaccination", label: "Vaccination" },
          { value: "other", label: "Other" },
        ]}
      />
      <Toggle checked={allDay} onChange={setAllDay} label="All day" />
      {allDay ? (
        <div className="grid grid-cols-2 gap-3">
          <DateInput label="From" value={start} onChange={(d) => {
              setStart(d);
              if (end < d) setEnd(d);
            }} />
          <DateInput label="Until" value={end} min={start} onChange={setEnd} />
        </div>
      ) : (
        <>
          <TimeField
            label="Starts"
            value={start}
            allowFuture
            allowNow={false}
            nudges={[-60, -15, 15, 60]}
            onChange={(t) => {
              setEnd((e) => e + (t - start));
              setStart(t);
            }}
          />
          <TimeField label="Ends" value={end} min={start} allowFuture allowNow={false} nudges={[-30, -15, 15, 30]} onChange={setEnd} />
        </>
      )}
      <div>
        <label htmlFor={locId} className="eyebrow">
          Where <span className="font-semibold tracking-normal normal-case">(optional)</span>
        </label>
        <input
          id={locId}
          value={location}
          maxLength={120}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Clinic, address…"
          className="mt-2 block h-12 w-full rounded-btn bg-sunk px-4 text-body text-ink outline-none ring-1 ring-inset ring-transparent placeholder:text-muted/80 focus:ring-primary night:bg-raised"
        />
      </div>
      <NoteField value={note} onChange={setNote} />
      <SheetFooter
        primary={
          <Button size="lg" block onClick={save}>
            {editing ? "Save changes" : "Add to calendar"}
          </Button>
        }
      />
    </FormStack>
  );
}

function DateInput({ label, value, min, onChange }: { label: string; value: number; min?: number; onChange: (dayStart: number) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="eyebrow">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={dayKey(value)}
        min={min !== undefined ? dayKey(min) : undefined}
        onChange={(e) => {
          const d = parseDayKey(e.target.value);
          if (d !== null) onChange(d);
        }}
        className="mt-2 block h-12 w-full rounded-btn bg-sunk px-3 text-body text-ink outline-none ring-1 ring-inset ring-transparent focus:ring-primary night:bg-raised"
      />
    </div>
  );
}
