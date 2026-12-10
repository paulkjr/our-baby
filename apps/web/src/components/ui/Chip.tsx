import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

/** Toggle chip (aria-pressed). Used for filters and quick picks. */
export function Chip({
  selected = false,
  icon,
  className,
  children,
  ...rest
}: { selected?: boolean; icon?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cx(
        "press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-caption font-bold disabled:opacity-40",
        selected
          ? "bg-ink text-bg night:bg-primary night:text-on-primary"
          : "bg-surface text-ink ring-1 ring-inset ring-line hover:bg-sunk night:bg-raised",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
