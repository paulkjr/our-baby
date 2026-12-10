"use client";

import { ChevronLeft, X } from "lucide-react";
import { cx } from "./cx";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Bottom sheet (centred dialog from md up) on the native <dialog>: focus is
 * trapped, Esc closes, and the page behind becomes inert.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  variant = "default",
  origin,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** "measure": full-height picker with a Back button instead of a close button. */
  variant?: "default" | "measure";
  /** Opt-in: on wide screens the sheet grows from this point (the tapped row), like the Okie calendar. */
  origin?: { x: number; y: number } | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Grow from the tapped row: offsets are layout values, untouched by the opening transform.
      d.style.transformOrigin = origin ? `${origin.x - d.offsetLeft}px ${origin.y - d.offsetTop}px` : "";
      // Start on the sheet itself, not its first button: iOS Safari otherwise draws a
      // focus ring on Back/Close after a tap. Tab still moves straight into the controls.
      d.focus();
    } else if (!open && d.open) d.close();
  }, [open, origin]);

  return (
    <dialog
      ref={ref}
      className={cx("sheet", variant === "measure" && "sheet-measure", origin && "sheet-grow")}
      aria-labelledby={titleId}
      tabIndex={-1}
      onCancel={(e) => {
        // React passes a nested sheet's cancel (Esc) up its tree; only the top sheet closes.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={cx("flex max-h-[inherit] flex-col", variant === "measure" && "h-full")}>
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-line md:hidden" aria-hidden />
        {variant === "measure" ? (
          <header className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center gap-2 px-3 pt-2 pb-1">
            <button
              type="button"
              aria-label="Back without saving"
              onClick={onClose}
              className="press grid size-11 place-items-center rounded-full text-ink hover:bg-measure-tint"
            >
              <ChevronLeft className="size-6" strokeWidth={2.25} />
            </button>
            <div className="min-w-0 text-center">
              <h2 id={titleId} className="truncate text-headline font-extrabold text-ink">
                {title}
              </h2>
              {subtitle && <p className="truncate text-caption text-muted">{subtitle}</p>}
            </div>
            <span aria-hidden />
          </header>
        ) : (
          <header className="flex shrink-0 items-start justify-between gap-3 px-5 pt-3 pb-3">
            <div className="min-w-0 pt-1.5">
              <h2 id={titleId} className="font-display text-title text-ink">
                {title}
              </h2>
              {subtitle && <p className="mt-0.5 text-caption text-muted">{subtitle}</p>}
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="press grid size-11 shrink-0 place-items-center rounded-full bg-sunk text-muted hover:text-ink night:bg-raised"
            >
              <X className="size-5" strokeWidth={2.25} />
            </button>
          </header>
        )}
        <div
          className={cx(
            "min-h-0 flex-1 overscroll-contain",
            variant === "measure" ? "flex flex-col overflow-hidden px-5" : "overflow-y-auto px-5 pb-5",
          )}
        >
          {children}
        </div>
        {footer && (
          <footer
            className={cx(
              "shrink-0 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]",
              variant === "measure" ? "bg-measure-bg" : "border-t border-line/70 bg-surface",
            )}
          >
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
