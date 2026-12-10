"use client";

import { Trash2 } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import type { BabyEvent } from "@/lib/types";
import { useData, useUnits } from "@/lib/store";
import { ms } from "@/lib/time";

export function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="eyebrow">
        Note <span className="font-semibold tracking-normal normal-case">(optional)</span>
      </label>
      <textarea
        id={id}
        value={value}
        maxLength={280}
        rows={2}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Anything worth remembering"
        className="mt-2 block w-full resize-none rounded-btn bg-sunk px-4 py-3 text-body text-ink placeholder:text-muted/80 outline-none ring-1 ring-inset ring-transparent focus:ring-primary night:bg-raised"
      />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  icon,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  /** Optional mark before the label (e.g. a calendar colour). */
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="press flex w-full items-center gap-3 rounded-btn bg-sunk px-4 py-3 text-left night:bg-raised"
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-callout font-bold text-ink">{label}</span>
        {description && <span className="block text-caption text-muted">{description}</span>}
      </span>
      <span
        className={cx(
          "relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200",
          checked ? "bg-primary" : "bg-line night:bg-divider",
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 left-0.5 size-6 rounded-full bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.2)] transition-transform duration-200 ease-[var(--ease-soft)]",
            checked && "translate-x-5",
          )}
        />
      </span>
    </button>
  );
}

/** "Logged by Alex at 2:14 PM · edited by Sam" */
export function Attribution({ e }: { e: BabyEvent }) {
  const { parents } = useData();
  const u = useUnits();
  const name = (id: string) => parents.find((p) => p.id === id)?.name ?? "someone";
  const edited = e.version > 1 && e.updatedBy !== e.createdBy;
  const source =
    e.source === "demo"
      ? "Demo entry"
      : `${e.source === "owlet" ? "Added from Owlet" : "Logged"} by ${name(e.createdBy)} at ${u.time(ms(e.createdAt))}`;
  return (
    <>
      {source}
      {edited && ` · edited by ${name(e.updatedBy)}`}
    </>
  );
}

export function FormStack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-6 pt-1">{children}</div>;
}

export function SheetFooter({
  onDelete,
  primary,
}: {
  onDelete?: () => void;
  primary: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      {onDelete && (
        <Button variant="danger" size="lg" onClick={onDelete} aria-label="Delete entry" className="px-5">
          <Trash2 className="size-5" strokeWidth={2.1} />
        </Button>
      )}
      <div className="min-w-0 flex-1">{primary}</div>
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-[12px] bg-danger-tint px-3.5 py-2.5 text-caption font-semibold text-danger">
      {children}
    </p>
  );
}
