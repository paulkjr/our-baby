"use client";

import { Check, Minus, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { displayParts, formatDisplay, nudgeDisplay, toCanonical, toDisplay, type MeasureSpec } from "@/lib/units";
import { Button } from "./Button";
import { Ruler } from "./Ruler";
import { Sheet } from "./Sheet";

/**
 * Dedicated measurement adjustment screen (bottle amounts, weights, lengths).
 * Works in the user's display unit; the saved value is left untouched until
 * Save, and Save without a change writes nothing. Mount with a fresh key per
 * open so the draft starts from the current value.
 */
export function MeasureSheet({
  open,
  onClose,
  title,
  subtitle,
  kicker,
  spec,
  value,
  fallback,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  /** Small label above the number, e.g. "Formula · 9:41 PM". */
  kicker?: string;
  spec: MeasureSpec;
  /** Current saved value in canonical units (ml, g, cm); null when nothing is recorded yet. */
  value: number | null;
  /** Starting point (display units) when value is null. */
  fallback?: number;
  /** Receives the new canonical value. Called only when it changed. */
  onSave: (canonical: number) => void;
}) {
  const original = value === null ? undefined : toDisplay(spec, value);
  const [draft, setDraft] = useState(original ?? fallback ?? (spec.min + spec.max) / 2);
  const changed = original === undefined || Math.abs(draft - original) > 1e-9;
  const parts = displayParts(spec, draft);

  function save() {
    if (changed) onSave(toCanonical(spec, draft));
    onClose();
  }

  const stepText = spec.unit === "lb" ? "1 oz" : formatDisplay(spec, spec.nudge);
  const nudge =
    "press grid size-14 place-items-center rounded-full bg-surface text-ink shadow-card ring-1 ring-line/70 hover:bg-measure-tint disabled:opacity-35 night:bg-raised";

  return (
    <Sheet
      variant="measure"
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={
        <Button variant="measure" size="lg" block onClick={save} icon={<Check className="size-5" strokeWidth={2.5} />}>
          {changed ? `Save ${formatDisplay(spec, draft)}` : "Done"}
        </Button>
      }
    >
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_8.5rem] gap-3 pb-2">
        <div className="flex min-w-0 flex-col justify-center">
          {kicker && <p className="eyebrow truncate">{kicker}</p>}
          <p className="font-display mt-2 flex flex-wrap items-baseline gap-x-2 text-ink" aria-live="polite" aria-atomic>
            {parts.map((p) => (
              <span key={p.unit} className="whitespace-nowrap">
                <span className="tabular text-[clamp(3.25rem,15vw,4.5rem)] leading-none tracking-tight">{p.value}</span>
                <span className="ml-1 text-title font-bold text-measure">{p.unit}</span>
              </span>
            ))}
          </p>
          <span className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-measure-tint px-3 py-1.5 text-caption font-extrabold text-measure">
            {spec.name}
          </span>
          <p className="mt-3 min-h-10 text-caption text-muted">
            {original !== undefined && changed ? (
              <>
                Was <span className="font-bold text-ink tabular">{formatDisplay(spec, original)}</span>
                {" · "}
                <button type="button" onClick={() => setDraft(original)} className="font-bold text-measure underline underline-offset-2">
                  Revert
                </button>
              </>
            ) : (
              "Drag the ruler or tap − / +"
            )}
          </p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              className={nudge}
              aria-label={`Decrease by ${stepText}`}
              disabled={draft <= spec.min}
              onClick={() => setDraft((d) => nudgeDisplay(spec, d, -1))}
            >
              <Minus className="size-6" strokeWidth={2.25} />
            </button>
            <button
              type="button"
              className={nudge}
              aria-label={`Increase by ${stepText}`}
              disabled={draft >= spec.max}
              onClick={() => setDraft((d) => nudgeDisplay(spec, d, 1))}
            >
              <Plus className="size-6" strokeWidth={2.25} />
            </button>
          </div>
        </div>
        <Ruler spec={spec} value={draft} onChange={setDraft} original={original} label={title} className="h-full min-h-0" />
      </div>
    </Sheet>
  );
}

