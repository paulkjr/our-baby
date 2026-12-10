"use client";

import type { ReactNode } from "react";
import { BabySetup } from "@/components/family/BabyDetails";
import { useLogStatus } from "@/lib/store";

/**
 * Renders its children only once the shared log is here (this phone's saved copy,
 * or the server's first answer). On the server, during hydration and while loading
 * it shows a skeleton shaped like the page; until the baby has details, the setup.
 */
export function ClientData({ children }: { children: ReactNode }) {
  const status = useLogStatus();
  if (status === "setup") return <BabySetup />;
  if (status !== "ready") return <ScreenSkeleton />;
  return <div className="fade-in">{children}</div>;
}

export function ScreenSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="flex items-start justify-between">
        <div>
          <div className="skeleton h-3.5 w-28 rounded-full" />
          <div className="skeleton mt-3 h-9 w-48 rounded-full" />
        </div>
        <div className="skeleton size-11 rounded-full" />
      </div>
      <div className="skeleton mt-6 h-[300px] rounded-card" />
      <div className="mt-6 grid grid-cols-4 gap-2.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-24 rounded-card" />
        ))}
      </div>
      <div className="skeleton mt-6 h-44 rounded-card" />
    </div>
  );
}
