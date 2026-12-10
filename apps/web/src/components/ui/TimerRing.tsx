import type { ReactNode } from "react";

/** Circular progress ring with content in the middle. progress is 0..1 (wraps). */
export function TimerRing({
  progress,
  color,
  size = 232,
  stroke = 12,
  running = false,
  children,
}: {
  progress: number;
  color: string;
  size?: number;
  stroke?: number;
  running?: boolean;
  children: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  const angle = p * 2 * Math.PI - Math.PI / 2;
  const knob = { x: size / 2 + r * Math.cos(angle), y: size / 2 + r * Math.sin(angle) };

  return (
    <div className="relative mx-auto grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunk)" strokeWidth={stroke} />
        {/* minute ticks */}
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI;
          const inner = r - stroke / 2 - (i % 5 === 0 ? 9 : 5);
          const outer = r - stroke / 2 - 3;
          return (
            <line
              key={i}
              x1={size / 2 + inner * Math.sin(a)}
              y1={size / 2 - inner * Math.cos(a)}
              x2={size / 2 + outer * Math.sin(a)}
              y2={size / 2 - outer * Math.cos(a)}
              stroke="var(--line)"
              strokeWidth={i % 5 === 0 ? 2 : 1}
              strokeLinecap="round"
            />
          );
        })}
        {p > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${p * c} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: "stroke-dasharray 600ms var(--ease-soft)" }}
          />
        )}
        {running && (
          <circle cx={knob.x} cy={knob.y} r={stroke / 2 + 3} fill="var(--surface)" stroke={color} strokeWidth={3} />
        )}
      </svg>
      <div className="relative flex flex-col items-center text-center">{children}</div>
    </div>
  );
}
