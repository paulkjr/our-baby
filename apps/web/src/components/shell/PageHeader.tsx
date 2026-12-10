"use client";

import { CloudOff } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DemoPill } from "@/components/family/DemoMode";
import { BabyAvatar } from "@/components/family/Photos";
import { useData, usePendingCount } from "@/lib/store";
import { useReachable } from "@/lib/sync";

/**
 * Shown while Our Baby's server can't be reached: what's logged meanwhile waits on
 * this phone and goes out by itself once the connection is back.
 */
export function SyncPill() {
  const pending = usePendingCount();
  const reachable = useReachable();
  if (reachable !== false) return null;
  return (
    <p
      role="status"
      title={pending > 0 ? `${pending} ${pending === 1 ? "change" : "changes"} waiting to be sent` : undefined}
      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-sunk px-3 py-1 text-caption font-bold text-muted night:bg-raised"
    >
      <CloudOff className="size-3.5 shrink-0" />
      {pending > 0 ? "Saved on this phone" : "Not connected"}
    </p>
  );
}

/** Family / settings shortcut shown in every mobile header (the sidebar has it on desktop). */
export function FamilyButton() {
  const { baby } = useData();
  return (
    <Link
      href="/more"
      aria-label={`${baby.name}'s profile and settings`}
      className="press grid size-11 place-items-center overflow-hidden rounded-full bg-surface shadow-card ring-1 ring-line/60 lg:hidden night:ring-line"
    >
      <BabyAvatar size={44} dinoSize={34} />
    </Link>
  );
}

export function PageHeader({
  eyebrow,
  title,
  actions,
  below,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
  below?: ReactNode;
}) {
  return (
    <header className="mb-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="font-display mt-1 truncate text-display text-ink">{title}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          <FamilyButton />
        </div>
      </div>
      <DemoPill />
      <SyncPill />
      {below}
    </header>
  );
}
