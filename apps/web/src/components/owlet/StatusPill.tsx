"use client";

import { Chip } from "@/components/ui/Chip";
import { cx } from "@/components/ui/cx";
import { setOwletDemo, useOwletDemo } from "@/lib/owlet/client";
import { DEMO_SCENARIOS } from "@/lib/owlet/demo";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/owlet/status";
import type { OwletStatus } from "@/lib/owlet/types";

/** Connection status of the sock. Never an alarm colour: green, amber or grey only. */
export function OwletStatusPill({ status, loading, className }: { status: OwletStatus | null; loading?: boolean; className?: string }) {
  const tone = status ? STATUS_TONE[status] : "idle";
  return (
    <span
      aria-live="polite"
      className={cx(
        "inline-flex h-7 max-w-full shrink-0 items-center gap-1.5 rounded-full px-2.5 text-caption font-extrabold whitespace-nowrap",
        tone === "live" ? "bg-care-tint text-primary" : tone === "attention" ? "bg-feed-tint text-ink" : "bg-sunk text-muted",
        className,
      )}
    >
      <span
        aria-hidden
        className={cx(
          "size-2 shrink-0 rounded-full",
          tone === "live" ? "pulse-dot bg-success text-success" : tone === "attention" ? "bg-warning" : "bg-divider",
        )}
      />
      <span className="truncate">{status ? STATUS_LABEL[status] : loading ? "Checking…" : "Checking…"}</span>
    </span>
  );
}

/** Shown on every screen that uses test or demo data. `controls`: also the demo's situations. */
export function TestDataBanner({ controls = false }: { controls?: boolean }) {
  const demo = useOwletDemo();
  if (!demo) {
    return (
      <p
        role="note"
        className="mb-4 rounded-[14px] border-2 border-dashed border-warning bg-feed-tint px-4 py-2.5 text-caption font-extrabold text-ink"
      >
        Test data, not real readings. Our Baby was started with OWLET_FIXTURE for screenshots; nothing from it is saved.
      </p>
    );
  }
  return (
    <div role="note" className="mb-4 rounded-[14px] border-2 border-dashed border-warning bg-feed-tint px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-caption font-extrabold text-ink">
          Owlet demo: made-up readings to show how these screens work. Not real, and nothing from it is saved.
        </p>
        <button
          type="button"
          onClick={() => setOwletDemo(null)}
          className="press h-9 shrink-0 rounded-full bg-surface px-3.5 text-caption font-extrabold text-ink ring-1 ring-line hover:bg-sunk night:bg-raised"
        >
          Turn off
        </button>
      </div>
      {controls && (
        <div role="group" aria-label="Demo situation" className="mt-2.5 flex flex-wrap gap-2">
          {DEMO_SCENARIOS.map((s) => (
            <Chip key={s.id} selected={demo === s.id} onClick={() => setOwletDemo(s.id)}>
              {s.label}
            </Chip>
          ))}
        </div>
      )}
    </div>
  );
}

/** Starts the Owlet demo on this device. */
export function TryDemoButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => setOwletDemo("live")}
      className={cx(
        "press inline-flex h-10 shrink-0 items-center rounded-[12px] px-3 text-caption font-extrabold text-primary ring-1 ring-inset ring-line hover:bg-sunk",
        className,
      )}
    >
      Try the demo
    </button>
  );
}
