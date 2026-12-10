"use client";

import { useId, useState, type FormEvent } from "react";
import { BabyDino, LeafSprig } from "@/components/art/BabyDino";
import { ForestScene } from "@/components/art/ForestScene";
import { useSession } from "@/components/auth/SessionProvider";
import { DemoStart } from "@/components/family/DemoMode";
import { ScreenSkeleton } from "@/components/shell/ClientData";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Sheet";
import { useNow } from "@/lib/clock";
import { actions, legacyState } from "@/lib/store";
import { dayKey, iso, parseDayKey } from "@/lib/time";
import type { Baby } from "@/lib/types";

const FIELD =
  "mt-2 block h-12 w-full rounded-btn bg-sunk px-4 text-body text-ink outline-none ring-1 ring-inset ring-transparent placeholder:text-muted/80 focus:ring-primary night:bg-raised";

const pad = (n: number) => String(n).padStart(2, "0");

/** "14:05" for a birth time, or "" when it was saved without one (local midnight). */
function timeOf(t: number): string {
  const d = new Date(t);
  return d.getHours() === 0 && d.getMinutes() === 0 ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Real entries this browser kept from before sharing (demo ones don't count). */
export function legacyCount(): number {
  const s = legacyState();
  if (!s) return 0;
  return s.events.filter((e) => e.source !== "demo" && e.deletedAt === null).length + s.items.filter((i) => i.deletedAt === null).length;
}

/** Name and birth date (time optional). Used to set the baby up, and by parents to correct it. */
function BabyForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: { name: string; birthAt: number | null };
  submitLabel: string;
  onSubmit: (details: Pick<Baby, "name" | "birthAt">) => void;
}) {
  const now = useNow("minute");
  const nameId = useId();
  const dateId = useId();
  const timeId = useId();
  const [name, setName] = useState(initial.name);
  const [date, setDate] = useState(initial.birthAt === null ? "" : dayKey(initial.birthAt));
  const [time, setTime] = useState(initial.birthAt === null ? "" : timeOf(initial.birthAt));
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setError("Add the baby's name.");
    const day = parseDayKey(date);
    if (day === null) return setError("Add the birth date.");
    const m = /^(\d{2}):(\d{2})$/.exec(time);
    const d = new Date(day);
    if (m) d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    const birthAt = d.getTime();
    if (birthAt > now) return setError("The birth date can't be in the future.");
    onSubmit({ name: n, birthAt: iso(birthAt) });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <label htmlFor={nameId} className="eyebrow">
          Name
        </label>
        <input
          id={nameId}
          value={name}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          placeholder="Baby's name"
          className={FIELD}
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-3">
        <div>
          <label htmlFor={dateId} className="eyebrow">
            Born on
          </label>
          <input
            id={dateId}
            type="date"
            value={date}
            max={dayKey(now)}
            onChange={(e) => {
              setDate(e.target.value);
              setError(null);
            }}
            className={`${FIELD} px-3`}
          />
        </div>
        <div>
          <label htmlFor={timeId} className="eyebrow">
            At <span className="font-semibold tracking-normal normal-case">(optional)</span>
          </label>
          <input
            id={timeId}
            type="time"
            value={time}
            onChange={(e) => {
              setTime(e.target.value);
              setError(null);
            }}
            className={`${FIELD} px-3`}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-callout font-semibold text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" block>
        {submitLabel}
      </Button>
    </form>
  );
}

/**
 * Shown while the shared log has no baby yet: a parent adds the name and birth date
 * (everything else waits on it); anyone else is told a parent will.
 */
export function BabySetup() {
  const { me } = useSession();
  const [legacy] = useState(legacyCount);
  if (!me) return <ScreenSkeleton />;
  const parent = me.role === "parent";
  return (
    <div className="fade-in mx-auto max-w-[480px]">
      <Card className="overflow-hidden">
        <div className="relative h-28">
          <ForestScene className="absolute inset-0 h-full w-full" />
        </div>
        <div className="px-5 pb-5">
          <span className="relative -mt-11 grid size-20 place-items-center rounded-full bg-surface shadow-card ring-4 ring-surface">
            <BabyDino size={64} />
          </span>
          <p className="eyebrow mt-4">Welcome, {me.displayName}</p>
          <h1 className="font-display mt-1 text-display text-ink">{parent ? "Who are we logging for?" : "Almost ready"}</h1>
          {parent ? (
            <>
              <p className="mt-2 text-callout text-muted">
                Add the baby&apos;s name and birth date. Everyone you invite logs into this one shared log.
              </p>
              <div className="mt-5">
                <BabyForm initial={{ name: me.baby, birthAt: null }} submitLabel="Start the log" onSubmit={(d) => actions.setBaby(d)} />
              </div>
              <DemoStart />
              {legacy > 0 && (
                <p className="mt-4 rounded-[14px] bg-sunk px-3.5 py-3 text-caption text-muted night:bg-raised">
                  This browser also has {legacy.toLocaleString()} {legacy === 1 ? "entry" : "entries"} from before sharing. Once the log
                  is started you can add {legacy === 1 ? "it" : "them"} from Settings, under Your data.
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-callout text-muted">
              A parent is adding the baby&apos;s details. The log opens here as soon as they have.
            </p>
          )}
          <LeafSprig className="mx-auto mt-5 h-6 w-14 text-secondary" />
        </div>
      </Card>
    </div>
  );
}

/** A parent correcting the baby's name or birth (Settings). */
export function BabyDetailsSheet({ open, onClose, baby, onSaved }: { open: boolean; onClose: () => void; baby: Baby; onSaved: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Baby's details" subtitle="Everyone in the family sees the change">
      <BabyForm
        initial={{ name: baby.name, birthAt: Date.parse(baby.birthAt) }}
        submitLabel="Save"
        onSubmit={(d) => {
          actions.setBaby(d);
          onClose();
          onSaved();
        }}
      />
    </Sheet>
  );
}
