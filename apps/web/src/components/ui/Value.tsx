import { durationParts } from "@/lib/time";
import { cx } from "./cx";

/** "11h 20m" with the unit glyphs set smaller, the way the design system shows quantities. */
export function Duration({ ms, className, unitClass }: { ms: number; className?: string; unitClass?: string }) {
  return (
    <span className={cx("tabular", className)}>
      {durationParts(ms).map((p, i) => (
        <span key={p.unit}>
          {i > 0 && " "}
          {p.value}
          <span className={cx("ml-px text-[0.6em] font-bold text-muted", unitClass)}>{p.unit}</span>
        </span>
      ))}
    </span>
  );
}

export function Quantity({
  value,
  unit,
  className,
  unitClass,
}: {
  value: number | string;
  unit?: string;
  className?: string;
  unitClass?: string;
}) {
  return (
    <span className={cx("tabular", className)}>
      {value}
      {unit && <span className={cx("ml-1 text-[0.6em] font-bold text-muted", unitClass)}>{unit}</span>}
    </span>
  );
}
