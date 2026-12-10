"use client";

// Demo mode, for before the baby is born: the family's shared log holds a sample baby
// and a week of entries (lib/server/log.ts). A parent starts it from the setup screen and
// ends it from Settings with "Start for real", which empties the log for everyone.

import { FlaskConical, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Section } from "@/components/screens/shared";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/auth/client";
import { dropPending, useDemo } from "@/lib/store";
import { syncNow } from "@/lib/sync";

async function switchDemo(action: "start" | "end") {
  const r = await api<{ ok: true }>("/api/log/demo", { method: "POST", body: { action } });
  if (r.ok) {
    // This phone's unsent changes belong to the log that's gone.
    if (action === "end") dropPending();
    await syncNow();
  }
  return r;
}

/** Shown in page headers while the log is the demo: everyone knows it's sample data. */
export function DemoPill() {
  const demo = useDemo();
  if (!demo) return null;
  return (
    <Link
      href="/more#demo"
      className="press mt-2 mr-2 inline-flex items-center gap-1.5 rounded-full bg-measure-tint px-3 py-1 text-caption font-bold text-measure"
    >
      <FlaskConical className="size-3.5 shrink-0" />
      Demo · sample data
    </Link>
  );
}

/** On the setup screen, for a parent: try the app before the baby is born. */
export function DemoStart() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-5 rounded-[14px] bg-sunk px-3.5 py-3.5 night:bg-raised">
      <p className="text-callout font-extrabold text-ink">Not born yet?</p>
      <p className="mt-0.5 text-caption text-muted">
        Try Our Baby with a sample baby and a week of feeds, sleeps and diapers. Everyone in the family sees the same demo until you
        start for real in Settings.
      </p>
      <Button
        className="mt-3"
        variant="secondary"
        block
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const r = await switchDemo("start");
          if (!r.ok) setError(r.error);
          setBusy(false);
        }}
      >
        <FlaskConical className="size-4.5" />
        {busy ? "Starting the demo…" : "Try it with sample data"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-caption font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Settings, while the log is the demo: what it is, and (for a parent) "Start for real". */
export function DemoSection() {
  const demo = useDemo();
  const { me } = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!demo) return null;
  const parent = me?.role === "parent";

  async function startForReal() {
    setBusy(true);
    setError(null);
    const r = await switchDemo("end");
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    toast({ message: "The demo is gone. Add the baby's details to start the real log." });
  }

  return (
    <Section title="Demo mode" id="demo">
      <Card className="p-4">
        <div className="flex gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-measure-tint text-measure">
            <FlaskConical className="size-5" />
          </span>
          <div>
            <p className="text-callout font-extrabold text-ink">This is sample data</p>
            <p className="text-caption text-muted">
              The baby and the entries are a demo, the same for everyone in the family. Try anything: it all goes when{" "}
              {parent ? "you start" : "a parent starts"} for real.
            </p>
          </div>
        </div>
        {parent && (
          <Button className="mt-4" variant="secondary" block onClick={() => setOpen(true)}>
            <RotateCcw className="size-4.5" />
            Start for real
          </Button>
        )}
      </Card>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Start for real?"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" variant="secondary" onClick={() => setOpen(false)}>
              Keep the demo
            </Button>
            <Button size="lg" variant="danger" disabled={busy} onClick={() => void startForReal()}>
              {busy ? "Clearing…" : "Clear the demo"}
            </Button>
          </div>
        }
      >
        <p className="text-callout text-muted">
          This removes the sample baby and every entry and calendar plan, for everyone in the family. It can&apos;t be undone.
          Accounts and pictures stay. Then Our Baby asks for the baby&apos;s name and birth date.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-callout font-semibold text-danger">
            {error}
          </p>
        )}
      </Sheet>
    </Section>
  );
}
