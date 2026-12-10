"use client";

import { CloudOff, Pencil, Ruler, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { BabyDino, LeafSprig } from "@/components/art/BabyDino";
import { BackupControls } from "@/components/data/BackupControls";
import { MoveLegacy } from "@/components/data/MoveLegacy";
import { ForestScene } from "@/components/art/ForestScene";
import { useSession } from "@/components/auth/SessionProvider";
import { BabyDetailsSheet } from "@/components/family/BabyDetails";
import { DemoSection } from "@/components/family/DemoMode";
import { BabyAvatar, CameraBadge, PhotoSheet } from "@/components/family/Photos";
import { FamilySection } from "@/components/family/FamilySection";
import { PageHeader } from "@/components/shell/PageHeader";
import { Card } from "@/components/ui/Card";
import { MeasureSheet } from "@/components/ui/MeasureSheet";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/Toast";
import { useNow } from "@/lib/clock";
import { activeEvents } from "@/lib/events";
import { actions, currentUnits, useData, useDemo, usePendingCount, useUnits } from "@/lib/store";
import { useReachable } from "@/lib/sync";
import { atTime, formatAge, ms, startOfDay } from "@/lib/time";
import type { LengthUnit, ThemePref, TimeFormat, UnitPrefs, VolumeUnit, WeightUnit } from "@/lib/types";
import { Section } from "./shared";

type BirthField = "birthWeightG" | "birthLengthCm";

const BORN = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

function PrefRow<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_11.5rem] items-center gap-3">
      <div className="min-w-0">
        <p className="text-callout font-extrabold text-ink">{label}</p>
        <p className="truncate text-caption text-muted">{hint}</p>
      </div>
      <Segmented<T> label={label} value={value} onChange={onChange} options={options} />
    </div>
  );
}

function BirthTile({ label, value, onClick }: { label: string; value: string | null; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={`${label}: ${value ?? "not set"}${onClick ? ". Change" : ""}`}
      className="press min-w-0 rounded-[16px] bg-sunk px-3.5 py-3 text-left hover:bg-measure-tint night:bg-raised"
    >
      <span className="eyebrow block truncate">{label}</span>
      <span className="mt-0.5 flex items-center justify-between gap-2">
        <span className="font-display truncate text-headline text-ink tabular">{value ?? (onClick ? "Add" : "Not set")}</span>
        {onClick && <Ruler className="size-4.5 shrink-0 text-measure" />}
      </span>
    </button>
  );
}

export function MoreScreen() {
  const { baby, theme, events, prefs } = useData();
  const { me, refresh } = useSession();
  // Caregivers and viewers can't change the baby's details or import (their own theme and units are theirs).
  const canEdit = me?.role === "parent";
  const u = useUnits();
  const now = useNow("minute");
  const toast = useToast();
  const [details, setDetails] = useState<{ key: number; open: boolean }>({ key: 0, open: false });
  const waiting = usePendingCount();
  const reachable = useReachable();
  const demo = useDemo();
  const [picker, setPicker] = useState<{ field: BirthField; key: number; open: boolean } | null>(null);
  const [photo, setPhoto] = useState<{ key: number; open: boolean }>({ key: 0, open: false });
  // Only a parent changes the baby's picture (the server checks too).
  const canPhoto = me?.role === "parent";
  const count = activeEvents(events).length;
  const today = startOfDay(now);
  const setPref = (patch: Partial<UnitPrefs>) => actions.setPrefs(patch);
  const pickerSpec = picker?.field === "birthWeightG" ? u.spec.weight : u.spec.length;

  return (
    <>
      <PageHeader eyebrow="Family" title="Settings" />

      <Card className="overflow-hidden">
        <div className="relative h-24">
          <ForestScene className="absolute inset-0 h-full w-full" />
        </div>
        <div className="flex items-end gap-4 px-5 pb-5">
          {canPhoto ? (
            <button
              type="button"
              aria-label={`Change ${baby.name}'s picture`}
              onClick={() => setPhoto((p) => ({ key: p.key + 1, open: true }))}
              className="press relative -mt-10 shrink-0 rounded-full"
            >
              <span className="grid size-20 place-items-center overflow-hidden rounded-full bg-surface shadow-card ring-4 ring-surface">
                <BabyAvatar size={80} dinoSize={64} />
              </span>
              <CameraBadge className="-right-0.5 -bottom-0.5" />
            </button>
          ) : (
            <span className="-mt-10 grid size-20 shrink-0 place-items-center overflow-hidden rounded-full bg-surface shadow-card ring-4 ring-surface">
              <BabyAvatar size={80} dinoSize={64} />
            </span>
          )}
          <div className="min-w-0 flex-1 pt-3">
            <p className="font-display truncate text-title text-ink">{baby.name}</p>
            <p className="truncate text-caption text-muted">
              {formatAge(ms(baby.birthAt), now)} · born {BORN.format(ms(baby.birthAt))}
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              aria-label={`Change ${baby.name}'s name or birth date`}
              onClick={() => setDetails((d) => ({ key: d.key + 1, open: true }))}
              className="press grid size-11 shrink-0 place-items-center rounded-full bg-sunk text-muted hover:text-ink night:bg-raised"
            >
              <Pencil className="size-4.5" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5 px-5 pb-5">
          <BirthTile
            label="Birth weight"
            value={baby.birthWeightG === null ? null : u.weight(baby.birthWeightG)}
            onClick={canEdit ? () => setPicker((p) => ({ field: "birthWeightG", key: (p?.key ?? 0) + 1, open: true })) : undefined}
          />
          <BirthTile
            label="Birth length"
            value={baby.birthLengthCm === null ? null : u.length(baby.birthLengthCm)}
            onClick={canEdit ? () => setPicker((p) => ({ field: "birthLengthCm", key: (p?.key ?? 0) + 1, open: true })) : undefined}
          />
        </div>
      </Card>

      <div className="lg:grid lg:grid-cols-2 lg:gap-8">
        <div>
          <FamilySection />

          <Section title="Appearance" id="appearance">
            <Card className="p-4">
              <Segmented<ThemePref>
                size="lg"
                label="Theme"
                value={theme}
                onChange={(t) => actions.setTheme(t)}
                options={[
                  { value: "light", label: "Light" },
                  { value: "night", label: "Night" },
                  { value: "auto", label: "Auto" },
                ]}
              />
              <p className="mt-3 text-caption text-muted">
                Night is a dim, low-glare palette for feeds in the dark. Auto switches to it from{" "}
                {u.time(atTime(today, 20))} to {u.time(atTime(today, 7))}.
              </p>
            </Card>
          </Section>

          <Section title="Measurement & time" id="units">
            <Card className="space-y-4 p-4">
              <PrefRow<TimeFormat>
                label="Time"
                hint={`${u.time(atTime(today, 21, 41))} style`}
                value={prefs.time}
                onChange={(time) => setPref({ time })}
                options={[
                  { value: "12h", label: "12-hour" },
                  { value: "24h", label: "24-hour" },
                ]}
              />
              <PrefRow<VolumeUnit>
                label="Volume"
                hint="Bottles and feeds"
                value={prefs.volume}
                onChange={(volume) => setPref({ volume })}
                options={[
                  { value: "ml", label: "ml" },
                  { value: "floz", label: "fl oz" },
                ]}
              />
              <PrefRow<WeightUnit>
                label="Weight"
                hint="Birth weight, growth"
                value={prefs.weight}
                onChange={(weight) => setPref({ weight })}
                options={[
                  { value: "kg", label: "kg" },
                  { value: "lb", label: "lb" },
                ]}
              />
              <PrefRow<LengthUnit>
                label="Length"
                hint="Birth length, growth"
                value={prefs.length}
                onChange={(length) => setPref({ length })}
                options={[
                  { value: "cm", label: "cm" },
                  { value: "in", label: "in" },
                ]}
              />
              <div className="rounded-[14px] bg-sunk px-3.5 py-3 text-caption text-muted night:bg-raised">
                <p>
                  Preview: a <strong className="text-ink tabular">{u.volume(120)}</strong> bottle at{" "}
                  <strong className="text-ink tabular">{u.time(atTime(today, 21, 41))}</strong>
                </p>
                <p className="mt-1">
                  Applies everywhere in the app. Entries are stored in ml, grams and centimetres and only converted for display, so
                  switching never changes what you logged.
                </p>
              </div>
            </Card>
          </Section>
        </div>

        <div>
          <DemoSection />

          <Section title="Your data" id="data">
            <Card className="p-4">
              <div className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-care-tint text-primary">
                  <Users className="size-5" />
                </span>
                <div>
                  <p className="text-callout font-extrabold text-ink">Shared with your family</p>
                  <p className="text-caption text-muted">
                    {count.toLocaleString()} {count === 1 ? "entry" : "entries"} in one log on Our Baby&apos;s server. Everyone signed
                    in sees a new entry within seconds. Without a connection, entries wait on this phone and go out once it&apos;s back.
                  </p>
                </div>
              </div>
              {reachable === false && (
                <p role="status" className="mt-3 flex items-center gap-2 rounded-[14px] bg-sunk px-3.5 py-2.5 text-caption font-bold text-muted night:bg-raised">
                  <CloudOff className="size-4 shrink-0" />
                  {waiting > 0
                    ? `Not connected · ${waiting} ${waiting === 1 ? "change" : "changes"} saved on this phone`
                    : "Not connected · showing the last copy"}
                </p>
              )}
              {/* Moved into the demo, entries would go with it: the move waits for the real log. */}
              {canEdit && !demo && <MoveLegacy />}
              <BackupControls canImport={canEdit} />
            </Card>
          </Section>

          <Section title="About" id="about">
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <BabyDino size={44} />
                <div>
                  <p className="font-display text-headline text-ink">Our Baby</p>
                  <p className="text-caption text-muted">Version 0.1.0 · Shared log</p>
                </div>
                <LeafSprig className="ml-auto h-6 w-14 text-secondary" />
              </div>
              <p className="mt-3 flex gap-2 text-caption text-muted">
                <ShieldCheck className="mt-px size-4 shrink-0" />
                Time estimates are simple averages from your own log and general age ranges. They are not medical advice.
              </p>
            </Card>
          </Section>
        </div>
      </div>

      {canPhoto && photo.key > 0 && (
        <PhotoSheet
          key={photo.key}
          open={photo.open}
          onClose={() => setPhoto((p) => ({ ...p, open: false }))}
          title={`${baby.name}'s picture`}
          target={{ kind: "baby" }}
          version={me?.babyPhoto ?? null}
          preview={<BabyAvatar size={160} dinoSize={120} />}
          onSaved={() => void refresh()}
        />
      )}

      {canEdit && details.key > 0 && (
        <BabyDetailsSheet
          key={details.key}
          open={details.open}
          onClose={() => setDetails((d) => ({ ...d, open: false }))}
          baby={baby}
          onSaved={() => toast({ message: "Baby's details saved" })}
        />
      )}

      {picker && (
        <MeasureSheet
          key={picker.key}
          open={picker.open}
          onClose={() => setPicker((p) => (p ? { ...p, open: false } : p))}
          title={picker.field === "birthWeightG" ? "Birth weight" : "Birth length"}
          subtitle={baby.name}
          kicker={picker.field === "birthWeightG" ? "Weight at birth" : "Length at birth"}
          spec={pickerSpec}
          value={baby[picker.field]}
          fallback={
            picker.field === "birthWeightG"
              ? pickerSpec.unit === "lb"
                ? 7.5
                : 3.5
              : pickerSpec.unit === "in"
                ? 20
                : 50
          }
          onSave={(v) => {
            const field = picker.field;
            actions.setBabyMeasure(field, v);
            const units = currentUnits();
            toast({
              message: `${field === "birthWeightG" ? "Birth weight" : "Birth length"} saved · ${
                field === "birthWeightG" ? units.weight(v) : units.length(v)
              }`,
            });
          }}
        />
      )}

    </>
  );
}
