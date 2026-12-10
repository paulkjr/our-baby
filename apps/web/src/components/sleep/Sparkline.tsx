"use client";

import type { SeriesPoint } from "@/lib/owlet/types";
import { useUnits } from "@/lib/store";

/**
 * One reading over time (a single series: the title names it, no legend). Gaps in
 * the recording stay gaps; nothing is drawn across them.
 */
export function Sparkline({ points, label, unit, digits = 0 }: { points: SeriesPoint[]; label: string; unit: string; digits?: number }) {
  const u = useUnits();
  const vals = points.map((p) => p.v).filter((v): v is number => v !== null);
  if (vals.length < 2) return null;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const pad = Math.max(1, (max - min) * 0.15);
  const lo = min - pad;
  const hi = max + pad;
  const W = 300;
  const H = 64;
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.v === null) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
    pen = true;
  }
  const f = (v: number) => v.toFixed(digits);
  return (
    <figure className="m-0">
      <div className="flex gap-2">
        <div className="flex w-9 shrink-0 flex-col justify-between py-0.5 text-right text-micro text-muted tabular" aria-hidden>
          <span>{f(max)}</span>
          <span>{f(min)}</span>
        </div>
        <svg
          role="img"
          aria-label={`${label}: between ${f(min)} and ${f(max)} ${unit}`}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-16 min-w-0 flex-1 overflow-visible"
        >
          <line x1="0" x2={W} y1={H} y2={H} stroke="var(--chart-grid)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={d} fill="none" stroke="var(--chart-night)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <figcaption className="mt-1 flex justify-between pl-11 text-micro text-muted tabular">
        <span>{u.time(t0)}</span>
        <span>{u.time(t1)}</span>
      </figcaption>
    </figure>
  );
}
