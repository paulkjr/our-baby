import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export function Card({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cx("rounded-card bg-surface shadow-card ring-1 ring-line/50 night:ring-line", className)}
      {...rest}
    />
  );
}

export function SectionTitle({
  children,
  action,
  id,
  className,
}: {
  children: ReactNode;
  action?: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cx("mb-3 flex items-end justify-between gap-3", className)}>
      <h2 id={id} className="font-display text-title text-ink">
        {children}
      </h2>
      {action}
    </div>
  );
}
