import type { ReactNode } from "react";
import { BabyDino } from "@/components/art/BabyDino";

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-card border border-dashed border-line bg-surface/50 px-6 py-8 text-center">
      <BabyDino size={72} sleepy />
      <p className="font-display mt-3 text-headline text-ink">{title}</p>
      {children && <p className="mt-1 max-w-[30ch] text-caption text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
