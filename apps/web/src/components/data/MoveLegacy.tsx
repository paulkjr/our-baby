"use client";

import { ArrowUpFromLine } from "lucide-react";
import { useState } from "react";
import { importedMessage, sendToLog } from "@/components/data/BackupControls";
import { legacyCount } from "@/components/family/BabyDetails";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { makeBackup } from "@/lib/backup";
import { DEMO_BIRTH } from "@/lib/demo-data";
import { actions, getState, isMoved, legacyState, markMoved } from "@/lib/store";

/**
 * For a parent whose browser still has entries from before the log was shared: adds
 * them to the family's log once (demo entries stay behind). The old copy in this
 * browser is left as it is.
 */
export function MoveLegacy() {
  const toast = useToast();
  const [count] = useState(legacyCount);
  const [hidden, setHidden] = useState(isMoved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (hidden || count === 0) return null;

  async function move() {
    const old = legacyState();
    if (!old) return;
    setBusy(true);
    setError(null);
    const r = await sendToLog(makeBackup(old, Date.now()));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    // Birth weight and length, if they were really entered here (not the demo's) and the log has none yet.
    const baby = getState().baby;
    if (baby.birthWeightG === null && old.baby.birthWeightG !== null && old.baby.birthWeightG !== DEMO_BIRTH.weightG) {
      actions.setBabyMeasure("birthWeightG", old.baby.birthWeightG);
    }
    if (baby.birthLengthCm === null && old.baby.birthLengthCm !== null && old.baby.birthLengthCm !== DEMO_BIRTH.lengthCm) {
      actions.setBabyMeasure("birthLengthCm", old.baby.birthLengthCm);
    }
    markMoved();
    setHidden(true);
    toast({ message: importedMessage(r.data) });
  }

  return (
    <div className="mt-4 rounded-[16px] bg-care-tint px-4 py-3.5">
      <p className="text-callout font-extrabold text-ink">
        {count.toLocaleString()} {count === 1 ? "entry" : "entries"} from before sharing
      </p>
      <p className="mt-0.5 text-caption text-muted">
        This browser kept what was logged here before the family shared one log. Add {count === 1 ? "it" : "them"} so everyone
        sees {count === 1 ? "it" : "them"}. Demo entries stay behind.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-caption font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2.5">
        <Button size="sm" disabled={busy} icon={<ArrowUpFromLine className="size-4" />} onClick={() => void move()}>
          {busy ? "Adding…" : "Add to the shared log"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            markMoved();
            setHidden(true);
          }}
        >
          Not needed
        </Button>
      </div>
    </div>
  );
}
