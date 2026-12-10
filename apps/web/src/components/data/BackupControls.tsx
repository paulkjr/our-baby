"use client";

import { Download, FileWarning, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/auth/client";
import { BACKUP_MAX_BYTES, backupFileName, describeBackup, makeBackup, parseBackup, type Backup } from "@/lib/backup";
import { activeEvents } from "@/lib/events";
import { getState, useUnits } from "@/lib/store";
import { syncNow } from "@/lib/sync";
import { formatLongDate } from "@/lib/time";

type View =
  | { kind: "preview"; file: string; backup: Backup; skipped: number }
  | { kind: "error"; file: string; message: string };

interface Imported {
  added: number;
  updated: number;
  skipped: number;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Sends a backup (or this browser's entries from before sharing) to the shared log. Parents only. */
export async function sendToLog(backup: Backup) {
  const r = await api<Imported>("/api/log/import", { method: "POST", body: backup });
  if (r.ok) await syncNow();
  return r;
}

/** "Added 3, updated 1" and so on. */
export function importedMessage(r: Imported) {
  const n = r.added + r.updated;
  return n === 0
    ? "Nothing new in this backup"
    : r.updated === 0
      ? `Added ${plural(r.added, "entry", "entries")}`
      : r.added === 0
        ? `Updated ${plural(r.updated, "entry", "entries")}`
        : `Added ${r.added.toLocaleString()}, updated ${r.updated.toLocaleString()}`;
}

/** Downloads the family's log as it is on this phone, as one backup file. */
function downloadBackup(): { file: string; entries: number } {
  const now = Date.now();
  const s = getState();
  const file = backupFileName(now);
  const url = URL.createObjectURL(new Blob([JSON.stringify(makeBackup(s, now))], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Not at once: some browsers (iOS Safari) are still reading it after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { file, entries: activeEvents(s.events).length };
}

/**
 * Export (everyone) and Import (parents). The log is shared, so an import only adds:
 * new entries come in, newer edits replace older ones, and nothing is removed.
 */
export function BackupControls({ canImport }: { canImport: boolean }) {
  const u = useUnits();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const show = (v: View) => {
    setView(v);
    setOpen(true);
  };

  async function read(file: File) {
    if (file.size > BACKUP_MAX_BYTES) return show({ kind: "error", file: file.name, message: "This file is too large to be an Our Baby backup." });
    let text: string;
    try {
      text = await file.text();
    } catch {
      return show({ kind: "error", file: file.name, message: "This file couldn't be opened." });
    }
    const r = parseBackup(text);
    show(r.ok ? { kind: "preview", file: file.name, backup: r.backup, skipped: r.skipped } : { kind: "error", file: file.name, message: r.error });
  }

  async function bringIn(file: string, backup: Backup) {
    setBusy(true);
    const r = await sendToLog(backup);
    setBusy(false);
    if (!r.ok) {
      setView({ kind: "error", file, message: `${r.error} Nothing was changed.` });
      return;
    }
    setOpen(false);
    toast({ message: importedMessage(r.data) });
  }

  const info = view?.kind === "preview" ? describeBackup(view.backup) : null;

  return (
    <>
      <div className={canImport ? "mt-4 grid grid-cols-2 gap-2.5" : "mt-4"}>
        <Button
          variant="secondary"
          block
          icon={<Download className="size-4.5 shrink-0" />}
          onClick={() => {
            const r = downloadBackup();
            toast({ message: `Backup saved · ${plural(r.entries, "entry", "entries")}` });
          }}
        >
          Export
        </Button>
        {canImport && (
          <Button variant="secondary" block icon={<Upload className="size-4.5 shrink-0" />} onClick={() => input.current?.click()}>
            Import
          </Button>
        )}
      </div>
      <p className="mt-2 text-caption text-muted">
        A backup is one file with the whole log, calendar and baby&apos;s details. Keep it somewhere safe.
        {canImport && " Importing one adds its entries to the family's log."}
      </p>
      {canImport && (
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void read(file);
          }}
        />
      )}

      <Sheet
        open={open}
        onClose={() => !busy && setOpen(false)}
        title={view?.kind === "error" ? "Can't import this file" : "Import backup"}
        subtitle={view?.file}
        footer={
          view?.kind === "preview" ? (
            <div className="grid grid-cols-2 gap-3">
              <Button size="lg" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button size="lg" disabled={busy} onClick={() => void bringIn(view.file, view.backup)}>
                {busy ? "Importing…" : "Import"}
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Button size="lg" variant="secondary" onClick={() => setOpen(false)}>
                Close
              </Button>
              <Button size="lg" onClick={() => input.current?.click()}>
                Choose another
              </Button>
            </div>
          )
        }
      >
        {view?.kind === "error" && (
          <p className="flex gap-3 text-callout text-muted">
            <FileWarning className="mt-0.5 size-5 shrink-0 text-danger" />
            {view.message}
          </p>
        )}
        {view?.kind === "preview" && info && (
          <div className="space-y-4">
            <div className="rounded-[16px] bg-sunk px-4 py-3.5 night:bg-raised">
              <p className="text-callout font-extrabold text-ink">{info.babyName}&apos;s backup</p>
              <p className="text-caption text-muted">
                Made {formatLongDate(info.exportedAt)} at {u.time(info.exportedAt)}
              </p>
              <p className="mt-2 text-callout text-ink tabular">
                {plural(info.entries, "entry", "entries")} · {plural(info.plans, "calendar plan")}
              </p>
              {view.skipped > 0 && (
                <p className="mt-1 text-caption text-muted">
                  {plural(view.skipped, "damaged or repeated line")} in the file will be left out.
                </p>
              )}
            </div>
            <p className="text-callout text-muted">
              New entries are added to the family&apos;s log and edited ones updated. Nothing is removed, and everyone sees the
              result.
              {info.demoEntries > 0 && ` The file's ${plural(info.demoEntries, "demo entry", "demo entries")} are left out.`}
            </p>
          </div>
        )}
      </Sheet>
    </>
  );
}
