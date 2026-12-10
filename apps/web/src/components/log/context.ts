"use client";

import { createContext, useContext } from "react";

export type SheetKind = "chooser" | "bottle" | "breast" | "sleep" | "diaper";

export type SheetMode = "timer" | "past";

export interface LogApi {
  /** Opens a logging sheet for a new entry. Sleep and breastfeed sheets start on the timer unless mode is "past". */
  open: (kind: SheetKind, opts?: { mode?: SheetMode }) => void;
  /** Opens the edit sheet for an existing entry. */
  edit: (id: string) => void;
  /** Opens the ruler picker for a bottle's amount. */
  amount: (id: string) => void;
}

export const LogContext = createContext<LogApi>({ open: () => {}, edit: () => {}, amount: () => {} });

export const useLog = () => useContext(LogContext);
