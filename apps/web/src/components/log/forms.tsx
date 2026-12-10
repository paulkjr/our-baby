"use client";

import { ArrowLeftRight, Check, Play, Square } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BothIcon, BottleIcon, BreastIcon, DiaperIcon, DirtyIcon, MoonIcon, NapIcon, WetIcon } from "@/components/art/icons";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import { IconBadge } from "@/components/ui/StatTile";
import { MeasureSheet } from "@/components/ui/MeasureSheet";
import { Stepper } from "@/components/ui/Stepper";
import { TimeField } from "@/components/ui/TimeField";
import { useToast } from "@/components/ui/Toast";
import { useNow } from "@/lib/clock";
import {
  breastDurations,
  breastSegmentsFromMinutes,
  clampMl,
  CONTENT_LABEL,
  currentSide,
  DIAPER_LABEL,
  inferSleepKind,
  nextBreastSide,
  runningOf,
} from "@/lib/events";
import { actions, currentUnits, useData, useUnits } from "@/lib/store";
import { lastWhere } from "@/lib/stats";
import type {
  BabyEvent,
  BottleContent,
  BottleEvent,
  BreastfeedEvent,
  DiaperColor,
  DiaperConsistency,
  DiaperEvent,
  DiaperKind,
  Side,
  SleepEvent,
  SleepKind,
} from "@/lib/types";
import { DAY, formatClock, formatDuration, HOUR, MIN, ms } from "@/lib/time";
import { displayParts, toCanonical, toDisplay } from "@/lib/units";
import { useLog, type SheetKind, type SheetMode } from "./context";
import { Attribution, ErrorText, FormStack, NoteField, SheetFooter, Toggle } from "./fields";

export interface FormProps {
  open: boolean;
  onClose: () => void;
  /** Whole-minute timestamp captured when the sheet was opened (from the click handler). */
  openedAt: number;
}

const SIDE_LABEL: Record<Side, string> = { L: "Left", R: "Right" };

/** Toasts used after saving, with Undo and a shortcut to edit details. */
export function useFeedback() {
  const toast = useToast();
  const log = useLog();
  return {
    logged(message: string, id: string | null) {
      if (!id) return;
      toast({
        message,
        action: { label: "Undo", icon: "undo", onClick: () => actions.remove(id) },
        secondary: { label: "Edit", onClick: () => log.edit(id) },
      });
    },
    saved() {
      toast({ message: "Changes saved" });
    },
    /** A bottle amount was changed from the ruler: Undo puts the previous amount back. */
    amountChanged(id: string, beforeMl: number, afterMl: number) {
      toast({
        message: `Bottle updated · ${currentUnits().volume(afterMl)}`,
        action: {
          label: "Undo",
          icon: "undo",
          onClick: () =>
            actions.update(id, (e) => (e.type === "bottle" ? { ...e, detail: { ...e.detail, amountMl: beforeMl } } : e)),
        },
        secondary: { label: "Edit", onClick: () => log.edit(id) },
      });
    },
    /** A running timer was stopped: Undo re-opens it. */
    stopped(message: string, id: string | null) {
      if (!id) return;
      toast({
        message,
        action: { label: "Undo", icon: "undo", onClick: () => actions.resume(id) },
        secondary: { label: "Edit", onClick: () => log.edit(id) },
      });
    },
    deleted(id: string) {
      actions.remove(id);
      toast({ message: "Entry deleted", action: { label: "Undo", icon: "undo", onClick: () => actions.restore(id) } });
    },
  };
}

// ---------------------------------------------------------------- chooser

export function ChooserSheet({ open, onClose }: FormProps) {
  const log = useLog();
  const items: { kind: SheetKind; label: string; hint: string; tone: "feed" | "sleep" | "diaper"; icon: ReactNode }[] = [
    { kind: "bottle", label: "Bottle", hint: "Formula or expressed milk", tone: "feed", icon: <BottleIcon className="size-6" /> },
    { kind: "breast", label: "Breastfeed", hint: "Timer or past feed", tone: "feed", icon: <BreastIcon className="size-6" /> },
    { kind: "sleep", label: "Sleep", hint: "Nap or night sleep", tone: "sleep", icon: <MoonIcon className="size-6" /> },
    { kind: "diaper", label: "Diaper", hint: "Wet, dirty or both", tone: "diaper", icon: <DiaperIcon className="size-6" /> },
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Add to journal">
      <div className="grid grid-cols-2 gap-3 pt-1">
        {items.map((it) => (
          <button
            key={it.kind}
            type="button"
            onClick={() => log.open(it.kind)}
            className="press flex flex-col items-start gap-3 rounded-card bg-sunk p-4 text-left hover:bg-line/60 night:bg-raised"
          >
            <IconBadge tone={it.tone} size="lg">
              {it.icon}
            </IconBadge>
            <span>
              <span className="block text-headline font-extrabold text-ink">{it.label}</span>
              <span className="block text-caption text-muted">{it.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- bottle

export function BottleSheet({ open, onClose, openedAt, event }: FormProps & { event?: BottleEvent }) {
  const { events } = useData();
  const u = useUnits();
  const spec = u.spec.volume;
  const fb = useFeedback();
  const last = event ? null : (lastWhere(events, openedAt, (e) => e.type === "bottle") as BottleEvent | null);
  const [at, setAt] = useState(event ? ms(event.startAt) : openedAt);
  // Canonical ml, never rounded: an untouched amount is saved back exactly as it was.
  const [amountMl, setAmountMl] = useState(
    () => event?.detail.amountMl ?? last?.detail.amountMl ?? toCanonical(spec, spec.unit === "floz" ? 5 : 150),
  );
  const [content, setContent] = useState<BottleContent>(event?.detail.content ?? last?.detail.content ?? "formula");
  const [note, setNote] = useState(event?.note ?? "");
  const [ruler, setRuler] = useState(0); // >0: picker open; the number is its key
  const [rulerOpen, setRulerOpen] = useState(false);
  const display = toDisplay(spec, amountMl);

  function save() {
    const ml = clampMl(amountMl);
    if (event) {
      actions.update(event.id, (e) => (e.type === "bottle" ? { ...e, startAt: new Date(at).toISOString(), note, detail: { amountMl: ml, content } } : e));
      fb.saved();
    } else {
      const id = actions.logBottle(at, ml, content, note.trim());
      fb.logged(`Bottle logged · ${u.volume(ml)}`, id);
    }
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={event ? "Edit bottle" : "Log a bottle"}
      subtitle={event ? <Attribution e={event} /> : undefined}
      footer={
        <SheetFooter
          onDelete={
            event
              ? () => {
                  fb.deleted(event.id);
                  onClose();
                }
              : undefined
          }
          primary={
            <Button size="lg" block onClick={save} disabled={amountMl <= 0} icon={<Check className="size-5" strokeWidth={2.5} />}>
              {event ? "Save changes" : "Save bottle"}
            </Button>
          }
        />
      }
    >
      <FormStack>
        <Stepper
          label="Amount"
          unit={spec.symbol}
          value={display}
          onChange={(d) => setAmountMl(toCanonical(spec, d))}
          step={spec.nudge}
          min={0}
          max={spec.max}
          decimals={spec.unit === "floz" ? 1 : 0}
          format={(v) => displayParts(spec, v)[0].value}
          presets={spec.presets}
          onValueClick={() => {
            setRuler((n) => n + 1);
            setRulerOpen(true);
          }}
        />
        <div>
          <span className="eyebrow" id="bottle-content">
            Contents
          </span>
          <Segmented
            className="mt-2"
            label="Bottle contents"
            value={content}
            onChange={setContent}
            options={(Object.keys(CONTENT_LABEL) as BottleContent[]).map((k) => ({ value: k, label: CONTENT_LABEL[k] }))}
          />
        </div>
        <TimeField label="When" value={at} onChange={setAt} />
        <NoteField value={note} onChange={setNote} />
      </FormStack>
      {ruler > 0 && (
        <MeasureSheet
          key={ruler}
          open={rulerOpen}
          onClose={() => setRulerOpen(false)}
          title="Bottle amount"
          kicker={CONTENT_LABEL[content]}
          spec={spec}
          value={amountMl > 0 ? amountMl : null}
          fallback={spec.presets?.[1]}
          onSave={setAmountMl}
        />
      )}
    </Sheet>
  );
}

/** Ruler picker opened by tapping a bottle amount in a list; saves straight away. */
export function AmountSheet({ open, onClose, event }: { open: boolean; onClose: () => void; event: BottleEvent }) {
  const u = useUnits();
  const fb = useFeedback();
  return (
    <MeasureSheet
      open={open}
      onClose={onClose}
      title="Bottle amount"
      subtitle={`${CONTENT_LABEL[event.detail.content]} · ${u.time(ms(event.startAt))}`}
      kicker="Amount"
      spec={u.spec.volume}
      value={event.detail.amountMl}
      onSave={(ml) => {
        const before = event.detail.amountMl;
        const after = clampMl(ml);
        actions.update(event.id, (e) => (e.type === "bottle" ? { ...e, detail: { ...e.detail, amountMl: after } } : e));
        fb.amountChanged(event.id, before, after);
      }}
    />
  );
}

// ---------------------------------------------------------------- breastfeed

function RunningFeed({ feed, onStopped }: { feed: BreastfeedEvent; onStopped: (id: string | null, ms: number) => void }) {
  const now = useNow("second");
  const d = breastDurations(feed, now);
  const side = currentSide(feed);
  return (
    <div className="rounded-card bg-feed-tint/70 p-4 night:bg-feed-tint">
      <div className="flex items-center gap-2">
        <span className="pulse-dot size-2.5 rounded-full bg-feed text-feed" />
        <span className="eyebrow">Feeding now · {SIDE_LABEL[side]}</span>
      </div>
      <div className="font-display mt-2 text-display-xl text-ink tabular">{formatClock(d.L + d.R)}</div>
      <div className="mt-1 text-caption text-muted tabular">
        Left {formatDuration(d.L)} · Right {formatDuration(d.R)}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={() => actions.switchSide()} icon={<ArrowLeftRight className="size-5" />}>
          Switch
        </Button>
        <Button
          size="lg"
          onClick={() => onStopped(actions.stop("breastfeed"), d.L + d.R)}
          icon={<Square className="size-4 fill-current" />}
        >
          Stop
        </Button>
      </div>
    </div>
  );
}

export function SideButton({ side, suggested, onClick }: { side: Side; suggested: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "press relative flex h-36 flex-col items-center justify-center gap-1 rounded-card",
        suggested ? "bg-primary text-on-primary" : "bg-sunk text-ink hover:bg-line/60 night:bg-raised",
      )}
    >
      {suggested && (
        <span className="absolute top-3 rounded-full bg-on-primary/15 px-2 py-0.5 text-micro font-extrabold tracking-wider uppercase">
          Suggested
        </span>
      )}
      <span className="font-display text-display-xl leading-none">{side}</span>
      <span className="inline-flex items-center gap-1 text-callout font-bold">
        <Play className="size-4 fill-current" /> Start {SIDE_LABEL[side].toLowerCase()}
      </span>
    </button>
  );
}

export function BreastSheet({
  open,
  onClose,
  openedAt,
  event,
  initialMode = "timer",
}: FormProps & { event?: BreastfeedEvent; initialMode?: SheetMode }) {
  const { events } = useData();
  const fb = useFeedback();
  const running = runningOf(events, "breastfeed");
  const suggested = nextBreastSide(events);
  const [mode, setMode] = useState<SheetMode>(initialMode);

  const init = (() => {
    if (!event) return { first: suggested, l: suggested === "L" ? 12 : 8, r: suggested === "R" ? 12 : 8, at: openedAt - 25 * MIN };
    const d = breastDurations(event, openedAt);
    return {
      first: event.detail.segments[0].side,
      l: Math.round(d.L / MIN),
      r: Math.round(d.R / MIN),
      at: ms(event.startAt),
    };
  })();
  const [at, setAt] = useState(init.at);
  const [first, setFirst] = useState<Side>(init.first);
  const [left, setLeft] = useState(init.l);
  const [right, setRight] = useState(init.r);
  const [note, setNote] = useState(event?.note ?? "");

  const total = left + right;
  const endsInFuture = at + total * MIN > openedAt + MIN;

  function start(side: Side) {
    const id = actions.startBreast(side);
    fb.logged(`Feeding timer started · ${SIDE_LABEL[side]}`, id);
    onClose();
  }
  function save() {
    const firstMin = first === "L" ? left : right;
    const secondMin = first === "L" ? right : left;
    const segments = breastSegmentsFromMinutes(at, first, firstMin, secondMin);
    if (event) {
      actions.update(event.id, (e) =>
        e.type === "breastfeed"
          ? { ...e, startAt: segments[0].startAt, endAt: segments[segments.length - 1].endAt, note, detail: { segments } }
          : e,
      );
      fb.saved();
    } else {
      const id = actions.logBreast(segments, note.trim());
      fb.logged(`Breastfeed logged · ${formatDuration(total * MIN)}`, id);
    }
    onClose();
  }

  const editingRunning = event && event.endAt === null;
  const showPast = event ? !editingRunning : mode === "past";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={event ? "Edit breastfeed" : "Breastfeed"}
      subtitle={event ? <Attribution e={event} /> : undefined}
      footer={
        showPast ? (
          <SheetFooter
            onDelete={
              event
                ? () => {
                    fb.deleted(event.id);
                    onClose();
                  }
                : undefined
            }
            primary={
              <Button
                size="lg"
                block
                onClick={save}
                disabled={total <= 0 || endsInFuture}
                icon={<Check className="size-5" strokeWidth={2.5} />}
              >
                {event ? "Save changes" : "Save feed"}
              </Button>
            }
          />
        ) : editingRunning ? (
          <SheetFooter
            onDelete={() => {
              fb.deleted(event.id);
              onClose();
            }}
            primary={
              <Button size="lg" block variant="secondary" onClick={onClose}>
                Done
              </Button>
            }
          />
        ) : undefined
      }
    >
      <FormStack>
        {!event && (
          <Segmented
            label="How to log"
            value={mode}
            onChange={setMode}
            options={[
              { value: "timer", label: "Timer" },
              { value: "past", label: "Log a past feed" },
            ]}
          />
        )}
        {(editingRunning || (!event && mode === "timer")) &&
          (running ? (
            <RunningFeed
              feed={running}
              onStopped={(id, total) => {
                fb.stopped(`Breastfeed saved · ${formatDuration(total)}`, id);
                onClose();
              }}
            />
          ) : (
            <div>
              <p className="mb-3 text-callout text-muted">
                Last feed ended on the {SIDE_LABEL[suggested === "L" ? "R" : "L"].toLowerCase()}, so{" "}
                <strong className="text-ink">{SIDE_LABEL[suggested].toLowerCase()}</strong> is suggested.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <SideButton side="L" suggested={suggested === "L"} onClick={() => start("L")} />
                <SideButton side="R" suggested={suggested === "R"} onClick={() => start("R")} />
              </div>
            </div>
          ))}
        {showPast && (
          <>
            <TimeField label="Started" value={at} onChange={setAt} />
            <div>
              <span className="eyebrow">Started on</span>
              <Segmented
                className="mt-2"
                label="First side"
                value={first}
                onChange={setFirst}
                options={[
                  { value: "L", label: "Left" },
                  { value: "R", label: "Right" },
                ]}
              />
            </div>
            <Stepper label="Left side" unit="min" value={left} onChange={setLeft} step={1} min={0} max={90} />
            <Stepper label="Right side" unit="min" value={right} onChange={setRight} step={1} min={0} max={90} />
            {endsInFuture && <ErrorText>This feed would end in the future. Move the start time earlier.</ErrorText>}
            {event && event.detail.segments.length > 2 && (
              <p className="text-caption text-muted">Saving combines this feed&apos;s side switches into one left and one right stretch.</p>
            )}
            <NoteField value={note} onChange={setNote} />
          </>
        )}
      </FormStack>
    </Sheet>
  );
}

// ---------------------------------------------------------------- sleep

function RunningSleep({ sleep }: { sleep: SleepEvent }) {
  const u = useUnits();
  const now = useNow("second");
  return (
    <div className="rounded-card bg-sleep-tint/80 p-4 night:bg-sleep-tint">
      <div className="flex items-center gap-2">
        <span className="pulse-dot size-2.5 rounded-full bg-sleep text-sleep" />
        <span className="eyebrow">
          {sleep.detail.kind === "night" ? "Night sleep" : "Napping"} since {u.time(ms(sleep.startAt))}
        </span>
      </div>
      <div className="font-display mt-2 text-display-xl text-ink tabular">{formatClock(now - ms(sleep.startAt))}</div>
    </div>
  );
}

export function SleepSheet({
  open,
  onClose,
  openedAt,
  event,
  initialMode = "timer",
}: FormProps & { event?: SleepEvent; initialMode?: SheetMode }) {
  const { events } = useData();
  const fb = useFeedback();
  const running = runningOf(events, "sleep");
  const [mode, setMode] = useState<SheetMode>(initialMode);
  const [start, setStart] = useState(event ? ms(event.startAt) : initialMode === "timer" ? openedAt : openedAt - HOUR);
  const [end, setEnd] = useState(event?.endAt ? ms(event.endAt) : openedAt);
  const [kind, setKind] = useState<SleepKind>(event?.detail.kind ?? inferSleepKind(openedAt));
  const [kindTouched, setKindTouched] = useState(false);
  const [note, setNote] = useState(event?.note ?? "");

  const isRunningEdit = event && event.endAt === null;
  const past = event ? !isRunningEdit : mode === "past";
  const duration = end - start;
  const error = past
    ? duration <= 0
      ? "Wake-up time must be after the start."
      : duration >= DAY
        ? "A single sleep can't be 24 hours or longer."
        : null
    : null;

  function changeStart(t: number) {
    setStart(t);
    if (!event && !kindTouched) setKind(inferSleepKind(t));
  }
  function startTimer() {
    const id = actions.startSleep(kind, start);
    fb.logged(`${kind === "night" ? "Night sleep" : "Nap"} timer started`, id);
    onClose();
  }
  function save() {
    if (event) {
      actions.update(event.id, (e) => {
        if (e.type !== "sleep") return e;
        const startAt = new Date(start).toISOString();
        const endAt = isRunningEdit ? null : new Date(end).toISOString();
        const next = { ...e, startAt, endAt, note, detail: { kind } };
        // A saved Owlet summary describes the old times; drop it if they changed.
        if (startAt !== e.startAt || endAt !== e.endAt) delete next.monitoring;
        return next;
      });
      fb.saved();
    } else {
      const id = actions.logSleep(start, end, kind, note.trim());
      fb.logged(`${kind === "night" ? "Night sleep" : "Nap"} logged · ${formatDuration(duration)}`, id);
    }
    onClose();
  }

  const kindPicker = (
    <div>
      <span className="eyebrow">Type</span>
      <Segmented
        className="mt-2"
        size="lg"
        label="Sleep type"
        value={kind}
        onChange={(k) => {
          setKind(k);
          setKindTouched(true);
        }}
        options={[
          { value: "nap", label: "Nap", icon: <NapIcon className="size-5" /> },
          { value: "night", label: "Night", icon: <MoonIcon className="size-5" /> },
        ]}
      />
    </div>
  );

  let footer: ReactNode;
  if (event) {
    footer = (
      <SheetFooter
        onDelete={() => {
          fb.deleted(event.id);
          onClose();
        }}
        primary={
          <div className="flex gap-3">
            {isRunningEdit && (
              <Button
                size="lg"
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  actions.update(event.id, (e) =>
                    e.type === "sleep" ? { ...e, startAt: new Date(start).toISOString(), note, detail: { kind } } : e,
                  );
                  const id = actions.stop("sleep");
                  fb.stopped(`${kind === "night" ? "Night sleep" : "Nap"} ended`, id);
                  onClose();
                }}
              >
                Wake up
              </Button>
            )}
            <Button size="lg" className="flex-1" onClick={save} disabled={!!error} icon={<Check className="size-5" strokeWidth={2.5} />}>
              Save
            </Button>
          </div>
        }
      />
    );
  } else if (past) {
    footer = (
      <Button size="lg" block onClick={save} disabled={!!error} icon={<Check className="size-5" strokeWidth={2.5} />}>
        Save sleep
      </Button>
    );
  } else if (running) {
    footer = (
      <Button
        size="lg"
        block
        onClick={() => {
          const elapsed = Date.now() - ms(running.startAt);
          const id = actions.stop("sleep");
          fb.stopped(`Sleep ended · ${formatDuration(elapsed)}`, id);
          onClose();
        }}
        icon={<Square className="size-4 fill-current" />}
      >
        Wake up now
      </Button>
    );
  } else {
    footer = (
      <Button size="lg" block onClick={startTimer} icon={<Play className="size-5 fill-current" />}>
        Start {kind === "night" ? "night sleep" : "nap"} timer
      </Button>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={event ? `Edit ${kind === "night" ? "night sleep" : "nap"}` : "Sleep"}
      subtitle={event ? <Attribution e={event} /> : undefined}
      footer={footer}
    >
      <FormStack>
        {!event && (
          <Segmented
            label="How to log"
            value={mode}
            onChange={(m) => {
              setMode(m);
              if (m === "past" && start === openedAt) changeStart(openedAt - HOUR);
              if (m === "timer") changeStart(openedAt);
            }}
            options={[
              { value: "timer", label: "Timer" },
              { value: "past", label: "Log a past sleep" },
            ]}
          />
        )}
        {!event && !past && running ? (
          <RunningSleep sleep={running} />
        ) : (
          <>
            {kindPicker}
            <TimeField label="Fell asleep" value={start} onChange={changeStart} />
            {past && <TimeField label="Woke up" value={end} onChange={setEnd} min={start + MIN} />}
            {past && !error && (
              <p className="-mt-2 text-callout text-muted">
                Duration <strong className="text-ink tabular">{formatDuration(duration)}</strong>
              </p>
            )}
            {error && <ErrorText>{error}</ErrorText>}
            {(past || event) && <NoteField value={note} onChange={setNote} />}
          </>
        )}
      </FormStack>
    </Sheet>
  );
}

// ---------------------------------------------------------------- diaper

const COLORS: { value: DiaperColor; label: string; swatch: string }[] = [
  { value: "yellow", label: "Yellow", swatch: "#d8b24a" },
  { value: "green", label: "Green", swatch: "#7f8d3c" },
  { value: "brown", label: "Brown", swatch: "#8a5a35" },
  { value: "other", label: "Other", swatch: "transparent" },
];
const CONSISTENCY: { value: DiaperConsistency; label: string }[] = [
  { value: "runny", label: "Runny" },
  { value: "soft", label: "Soft" },
  { value: "firm", label: "Firm" },
];

export function DiaperKindPicker({ value, onChange }: { value: DiaperKind | null; onChange: (k: DiaperKind) => void }) {
  const opts: { k: DiaperKind; icon: ReactNode }[] = [
    { k: "wet", icon: <WetIcon className="size-7" /> },
    { k: "dirty", icon: <DirtyIcon className="size-7" /> },
    { k: "both", icon: <BothIcon className="size-7" /> },
  ];
  return (
    <div role="radiogroup" aria-label="Diaper type" className="grid grid-cols-3 gap-3">
      {opts.map(({ k, icon }) => {
        const sel = value === k;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={sel}
            onClick={() => onChange(k)}
            className={cx(
              "press flex h-28 flex-col items-center justify-center gap-2 rounded-card text-callout font-extrabold",
              sel ? "bg-diaper text-on-primary night:text-bg" : "bg-sunk text-ink hover:bg-line/60 night:bg-raised",
            )}
          >
            <span className={sel ? "" : "text-diaper"}>{icon}</span>
            {k === "both" ? "Both" : DIAPER_LABEL[k]}
          </button>
        );
      })}
    </div>
  );
}

export function DiaperSheet({ open, onClose, openedAt, event }: FormProps & { event?: DiaperEvent }) {
  const fb = useFeedback();
  const [at, setAt] = useState(event ? ms(event.startAt) : openedAt);
  const [kind, setKind] = useState<DiaperKind>(event?.detail.kind ?? "wet");
  const [color, setColor] = useState<DiaperColor | null>(event?.detail.color ?? null);
  const [consistency, setConsistency] = useState<DiaperConsistency | null>(event?.detail.consistency ?? null);
  const [rash, setRash] = useState(event?.detail.rash ?? false);
  const [note, setNote] = useState(event?.note ?? "");
  const dirty = kind !== "wet";

  function save() {
    const detail = { kind, color: dirty ? color : null, consistency: dirty ? consistency : null, rash };
    if (event) {
      actions.update(event.id, (e) => (e.type === "diaper" ? { ...e, startAt: new Date(at).toISOString(), note, detail } : e));
      fb.saved();
    } else {
      const id = actions.logDiaper(at, kind, detail, note.trim());
      fb.logged(`${DIAPER_LABEL[kind]} diaper logged`, id);
    }
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={event ? "Edit diaper" : "Log a diaper"}
      subtitle={event ? <Attribution e={event} /> : undefined}
      footer={
        <SheetFooter
          onDelete={
            event
              ? () => {
                  fb.deleted(event.id);
                  onClose();
                }
              : undefined
          }
          primary={
            <Button size="lg" block onClick={save} icon={<Check className="size-5" strokeWidth={2.5} />}>
              {event ? "Save changes" : "Save diaper"}
            </Button>
          }
        />
      }
    >
      <FormStack>
        <DiaperKindPicker value={kind} onChange={setKind} />
        {dirty && (
          <>
            <div>
              <span className="eyebrow">Color</span>
              <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Color">
                {COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={color === c.value}
                    onClick={() => setColor(color === c.value ? null : c.value)}
                    className={cx(
                      "press flex h-11 items-center justify-center gap-1.5 rounded-[12px] text-caption font-bold",
                      color === c.value ? "bg-ink text-bg night:bg-primary night:text-on-primary" : "bg-sunk text-ink night:bg-raised",
                    )}
                  >
                    <span
                      className="size-3 rounded-full ring-1 ring-black/10 night:ring-white/20"
                      style={{ background: c.swatch, borderStyle: c.value === "other" ? "dashed" : undefined }}
                    />
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="eyebrow">Consistency</span>
              <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Consistency">
                {CONSISTENCY.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={consistency === c.value}
                    onClick={() => setConsistency(consistency === c.value ? null : c.value)}
                    className={cx(
                      "press h-11 rounded-[12px] text-caption font-bold",
                      consistency === c.value ? "bg-ink text-bg night:bg-primary night:text-on-primary" : "bg-sunk text-ink night:bg-raised",
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        <Toggle checked={rash} onChange={setRash} label="Diaper rash" description="Flag redness to keep an eye on it" />
        <TimeField label="When" value={at} onChange={setAt} />
        <NoteField value={note} onChange={setNote} />
      </FormStack>
    </Sheet>
  );
}

export function sheetForEvent(e: BabyEvent): SheetKind {
  return e.type === "bottle" ? "bottle" : e.type === "breastfeed" ? "breast" : e.type === "sleep" ? "sleep" : "diaper";
}
