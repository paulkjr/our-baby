"use client";

import { Check, Undo2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface ToastInput {
  message: string;
  action?: { label: string; onClick: () => void; icon?: "undo" };
  secondary?: { label: string; onClick: () => void };
}
interface ToastState extends ToastInput {
  id: number;
}

const ToastContext = createContext<(t: ToastInput) => void>(() => {});

export const useToast = () => useContext(ToastContext);

let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);

  const show = useCallback((t: ToastInput) => setToast({ ...t, id: ++seq }), []);

  useEffect(() => {
    if (!toast) return;
    const handle = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 5000);
    return () => clearTimeout(handle);
  }, [toast]);

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 bottom-[calc(84px+env(safe-area-inset-bottom))] lg:bottom-6 lg:pl-[280px]"
      >
        {toast && (
          <div
            key={toast.id}
            role="status"
            className="toast-enter pointer-events-auto flex w-full max-w-[440px] items-center gap-3 rounded-[18px] bg-ink py-2 pr-2 pl-4 text-bg shadow-raised night:bg-raised night:text-ink night:ring-1 night:ring-line"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-bg/15 night:bg-primary/20">
              <Check className="size-4" strokeWidth={2.5} />
            </span>
            <span className="min-w-0 flex-1 text-callout font-semibold">{toast.message}</span>
            {toast.secondary && (
              <button
                type="button"
                onClick={() => {
                  toast.secondary!.onClick();
                  setToast(null);
                }}
                className="press h-11 shrink-0 rounded-[12px] px-3 text-callout font-bold text-bg/80 hover:text-bg night:text-muted night:hover:text-ink"
              >
                {toast.secondary.label}
              </button>
            )}
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.onClick();
                  setToast(null);
                }}
                className="press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] bg-bg/12 px-3.5 text-callout font-bold hover:bg-bg/20 night:bg-primary night:text-on-primary"
              >
                {toast.action.icon === "undo" && <Undo2 className="size-4" strokeWidth={2.5} />}
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
