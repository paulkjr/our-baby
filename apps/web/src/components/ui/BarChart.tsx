"use client";

import { useId, useState } from "react";
import { cx } from "./cx";

export interface ChartSeries {
  key: string;
  label: string;
  /** CSS colour, e.g. "var(--chart-night)" */
  color: string;
}

export interface ChartDatum {
  key: string;
  /** Short axis label ("M") */
  label: string;
  /** Full label for tooltip / table ("Mon, Dec 1") */
  fullLabel: string;
  values: Record<string, number>;
  highlight?: boolean;
}

function niceMax(v: number, step: number) {
  if (v <= 0) return step;
  return Math.ceil(v / step) * step;
}

/**
 * Stacked column chart (HTML/CSS, no library). Thin bars (≤24px) with a 4px
 * rounded data end and square baseline, 2px surface gaps between segments,
 * a legend for 2+ series, a direct label on the highlighted bar, hover/focus
 * tooltips, and an equivalent table for screen readers.
 */
export function BarChart({
  title,
  series,
  data,
  format,
  tickStep,
  height = 168,
  onSelect,
  reference,
}: {
  title: string;
  series: ChartSeries[];
  data: ChartDatum[];
  format: (v: number) => string;
  tickStep: number;
  height?: number;
  /** Makes every column a button (e.g. open that day's history). */
  onSelect?: (d: ChartDatum) => void;
  /** A dashed reference line, e.g. the period's average. */
  reference?: { value: number; label: string };
}) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const totals = data.map((d) => series.reduce((sum, s) => sum + (d.values[s.key] ?? 0), 0));
  // 8% headroom so the direct label on a full-height bar never runs into the legend.
  const max = niceMax(Math.max(...totals, reference?.value ?? 0, 0) * 1.08, tickStep);
  const ticks = [0, max / 2, max];

  return (
    <figure className="m-0">
      {series.length > 1 && (
        <figcaption className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted" aria-hidden>
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </figcaption>
      )}
      <div className="flex gap-2" aria-hidden={onSelect ? undefined : true}>
        {/* y axis */}
        <div className="relative w-9 shrink-0 text-right text-micro text-muted tabular" style={{ height }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t / max) * 100}%` }}>
              {format(t)}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {/* grid */}
          <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height }} aria-hidden>
            {reference && reference.value > 0 && (
              <div
                className="absolute inset-x-0 z-10 border-t-2 border-dashed border-ink/45"
                style={{ top: `${(1 - reference.value / max) * 100}%` }}
              >
                <span className="absolute right-0 -translate-y-full rounded-[6px] bg-surface/90 px-1 text-micro font-extrabold text-ink tabular">
                  {reference.label}
                </span>
              </div>
            )}
            {ticks.map((t) => (
              <div
                key={t}
                className={cx("absolute inset-x-0 border-t", t === 0 ? "border-divider/70" : "border-dashed border-chart-grid")}
                style={{ top: `${(1 - t / max) * 100}%` }}
              />
            ))}
          </div>
          <div className="relative flex" style={{ height }}>
            {data.map((d, i) => {
              const total = totals[i];
              const visible = series.filter((s) => (d.values[s.key] ?? 0) > 0);
              const Column = onSelect ? "button" : "div";
              return (
                <Column
                  key={d.key}
                  {...(onSelect
                    ? {
                        type: "button" as const,
                        onClick: () => onSelect(d),
                        onFocus: () => setActive(i),
                        onBlur: () => setActive((a) => (a === i ? null : a)),
                        "aria-label": `${d.fullLabel}: ${series.map((s) => `${s.label} ${format(d.values[s.key] ?? 0)}`).join(", ")}. Open`,
                      }
                    : {})}
                  className={cx(
                    "relative flex min-w-0 flex-1 justify-center",
                    onSelect ? "cursor-pointer focus-visible:outline-offset-[-2px]" : "cursor-default",
                  )}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                >
                  <div
                    className={cx(
                      "absolute inset-x-0.5 inset-y-0 rounded-[8px] transition-colors",
                      active === i ? "bg-sunk/70" : "bg-transparent",
                    )}
                  />
                  {d.highlight && total > 0 && (
                    <span
                      className="absolute z-10 -translate-y-full pb-1 text-micro font-extrabold whitespace-nowrap text-ink tabular"
                      style={{ bottom: `${(total / max) * 100}%` }}
                    >
                      {format(total)}
                    </span>
                  )}
                  <div className="relative flex h-full w-[min(24px,62%)] flex-col-reverse">
                    {visible.map((s, si) => {
                      const v = d.values[s.key] ?? 0;
                      const top = si === visible.length - 1;
                      return (
                        <div
                          key={s.key}
                          className={cx(
                            "w-full shrink-0 transition-[height] duration-500 ease-[var(--ease-soft)]",
                            si > 0 && "border-b-2 border-surface",
                            top && "rounded-t-[4px]",
                          )}
                          style={{ height: `max(3px, ${(v / max) * 100}%)`, background: s.color, boxSizing: "border-box" }}
                        />
                      );
                    })}
                  </div>
                  {active === i && (
                    <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 rounded-[12px] bg-ink px-3 py-2 text-caption whitespace-nowrap text-bg shadow-raised night:bg-raised night:text-ink night:ring-1 night:ring-line">
                      <div className="font-bold">{d.fullLabel}</div>
                      {series.map((s) => (
                        <div key={s.key} className="flex items-center gap-2 tabular">
                          <span className="size-2 rounded-[2px]" style={{ background: s.color }} />
                          <span className="opacity-80">{s.label}</span>
                          <span className="ml-auto pl-3 font-bold">{format(d.values[s.key] ?? 0)}</span>
                        </div>
                      ))}
                      {series.length > 1 && (
                        <div className="mt-1 flex justify-between border-t border-bg/20 pt-1 font-bold tabular night:border-line">
                          <span className="opacity-80">Total</span>
                          <span>{format(total)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </Column>
              );
            })}
          </div>
          {/* x axis */}
          <div className="mt-2 flex" aria-hidden>
            {data.map((d) => (
              <span
                key={d.key}
                className={cx(
                  "flex-1 text-center text-micro tabular",
                  d.highlight ? "font-extrabold text-ink" : "font-semibold text-muted",
                )}
              >
                {d.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <table id={tableId} className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
            {series.length > 1 && <th scope="col">Total</th>}
          </tr>
        </thead>
        <tbody>
          {data.map((d, i) => (
            <tr key={d.key}>
              <th scope="row">{d.fullLabel}</th>
              {series.map((s) => (
                <td key={s.key}>{format(d.values[s.key] ?? 0)}</td>
              ))}
              {series.length > 1 && <td>{format(totals[i])}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
