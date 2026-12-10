"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { getState, useAppState } from "@/lib/store";
import { MIN } from "@/lib/time";
import type { BabyEvent } from "@/lib/types";
import { LogContext, type SheetKind, type SheetMode } from "./context";
import { AmountSheet, BottleSheet, BreastSheet, ChooserSheet, DiaperSheet, SleepSheet, sheetForEvent } from "./forms";

interface SheetState {
  kind: SheetKind | "amount";
  mode: SheetMode;
  eventId: string | null;
  openedAt: number;
  nonce: number;
  open: boolean;
}

/**
 * Owns the one logging/editing sheet. Each open gets a fresh key so the form
 * starts clean; closing keeps the content mounted for the exit animation.
 */
export function LogSheetProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  const events = state?.events;
  const [sheet, setSheet] = useState<SheetState | null>(null);

  const open = useCallback((kind: SheetKind, opts?: { mode?: SheetMode }) => {
    const openedAt = Math.floor(Date.now() / MIN) * MIN;
    const mode = opts?.mode ?? "timer";
    setSheet((s) => ({ kind, mode, eventId: null, openedAt, nonce: (s?.nonce ?? 0) + 1, open: true }));
  }, []);

  // Reads the store directly so callers holding an older closure (e.g. a toast) still find new entries.
  const edit = useCallback((id: string) => {
    const e = getState().events.find((x) => x.id === id);
    if (!e) return;
    const openedAt = Math.floor(Date.now() / MIN) * MIN;
    setSheet((s) => ({ kind: sheetForEvent(e), mode: "past", eventId: id, openedAt, nonce: (s?.nonce ?? 0) + 1, open: true }));
  }, []);

  const amount = useCallback((id: string) => {
    const e = getState().events.find((x) => x.id === id);
    if (e?.type !== "bottle") return;
    const openedAt = Math.floor(Date.now() / MIN) * MIN;
    setSheet((s) => ({ kind: "amount", mode: "past", eventId: id, openedAt, nonce: (s?.nonce ?? 0) + 1, open: true }));
  }, []);

  const close = useCallback(() => setSheet((s) => (s ? { ...s, open: false } : s)), []);
  const api = useMemo(() => ({ open, edit, amount }), [open, edit, amount]);

  let content: ReactNode = null;
  if (sheet && events) {
    const props = { open: sheet.open, onClose: close, openedAt: sheet.openedAt };
    const k = sheet.nonce;
    const event: BabyEvent | undefined = sheet.eventId ? events.find((x) => x.id === sheet.eventId) : undefined;
    // Soft-deleted entries are still found, so the sheet can finish its exit animation.
    if (sheet.eventId && !event) content = null;
    else if (sheet.kind === "chooser") content = <ChooserSheet key={k} {...props} />;
    else if (sheet.kind === "amount")
      content = event?.type === "bottle" ? <AmountSheet key={k} open={sheet.open} onClose={close} event={event} /> : null;
    else if (sheet.kind === "bottle") content = <BottleSheet key={k} {...props} event={event?.type === "bottle" ? event : undefined} />;
    else if (sheet.kind === "breast")
      content = (
        <BreastSheet key={k} {...props} initialMode={sheet.mode} event={event?.type === "breastfeed" ? event : undefined} />
      );
    else if (sheet.kind === "sleep") content = (
        <SleepSheet key={k} {...props} initialMode={sheet.mode} event={event?.type === "sleep" ? event : undefined} />
      );
    else content = <DiaperSheet key={k} {...props} event={event?.type === "diaper" ? event : undefined} />;
  }

  return (
    <LogContext.Provider value={api}>
      {children}
      {content}
    </LogContext.Provider>
  );
}
