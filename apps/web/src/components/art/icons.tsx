// Duotone activity icons drawn to sit next to lucide's 24px / 2px-stroke set.
// Stroke is currentColor; the soft fill is currentColor at low opacity.

import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...rest }: P) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

const soft = { fill: "currentColor", fillOpacity: 0.18, stroke: "none" } as const;

export function BottleIcon(p: P) {
  return (
    <Svg {...p}>
      <path {...soft} d="M8.5 13h7v6.5a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2z" />
      <path d="M10 2.75h4M10.5 2.75 10 5.5h4l-.5-2.75" />
      <path d="M8.75 5.5h6.5a.75.75 0 0 1 .75.75v.5a.75.75 0 0 1-.75.75h-6.5A.75.75 0 0 1 8 6.75v-.5a.75.75 0 0 1 .75-.75z" />
      <path d="M8.5 7.5v12a2 2 0 0 0 2 2h3a2 2 0 0 0 2-2v-12" />
      <path d="M8.5 11h2.25M8.5 14h1.75M8.5 17h2.25" />
    </Svg>
  );
}

export function BreastIcon(p: P) {
  return (
    <Svg {...p}>
      <path {...soft} d="M12 20.5s-7.5-4.3-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.9-7.5 10.2-7.5 10.2z" />
      <path d="M12 20.5s-7.5-4.3-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.9-7.5 10.2-7.5 10.2z" />
      <path d="M12 2.5c-.9 1.2-1.4 2-1.4 2.7a1.4 1.4 0 0 0 2.8 0c0-.7-.5-1.5-1.4-2.7z" />
    </Svg>
  );
}

export function MoonIcon(p: P) {
  return (
    <Svg {...p}>
      <path {...soft} d="M20 14.6A8.3 8.3 0 1 1 9.4 4a6.6 6.6 0 0 0 10.6 10.6z" />
      <path d="M20 14.6A8.3 8.3 0 1 1 9.4 4a6.6 6.6 0 0 0 10.6 10.6z" />
      <path d="M16.5 3.5v3M15 5h3" />
    </Svg>
  );
}

export function NapIcon(p: P) {
  return (
    <Svg {...p}>
      <circle {...soft} cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
    </Svg>
  );
}

export function DiaperIcon(p: P) {
  return (
    <Svg {...p}>
      <path {...soft} d="M3.5 7h17v2.5c0 5-3.6 9-8.5 9.5-4.9-.5-8.5-4.5-8.5-9.5z" />
      <path d="M3.5 6h17v3.5c0 5-3.6 9-8.5 9.5C7.1 18.5 3.5 14.5 3.5 9.5z" />
      <path d="M3.5 9h3a2 2 0 0 1 2 2M20.5 9h-3a2 2 0 0 0-2 2" />
    </Svg>
  );
}

export function WetIcon(p: P) {
  return (
    <Svg {...p}>
      <path {...soft} d="M12 3c3.2 4 5.5 7.1 5.5 10.2a5.5 5.5 0 0 1-11 0C6.5 10.1 8.8 7 12 3z" />
      <path d="M12 3c3.2 4 5.5 7.1 5.5 10.2a5.5 5.5 0 0 1-11 0C6.5 10.1 8.8 7 12 3z" />
      <path d="M9.6 14.2a2.6 2.6 0 0 0 2.4 2.4" />
    </Svg>
  );
}

export function DirtyIcon(p: P) {
  return (
    <Svg {...p}>
      <path {...soft} d="M5 19.5h14a2 2 0 0 0 .6-3.9 2.6 2.6 0 0 0-2.4-3.4h-.4a2.7 2.7 0 0 0-2.3-3.7c.4-1.4-.4-3.2-2.5-4 .3 1.8-1.4 3-3 3.3A2.7 2.7 0 0 0 7.2 12h-.4a2.6 2.6 0 0 0-2.4 3.6A2 2 0 0 0 5 19.5z" />
      <path d="M5 19.5h14a2 2 0 0 0 .6-3.9 2.6 2.6 0 0 0-2.4-3.4h-.4a2.7 2.7 0 0 0-2.3-3.7c.4-1.4-.4-3.2-2.5-4 .3 1.8-1.4 3-3 3.3A2.7 2.7 0 0 0 7.2 12h-.4a2.6 2.6 0 0 0-2.4 3.6A2 2 0 0 0 5 19.5z" />
    </Svg>
  );
}

export function BothIcon(p: P) {
  return (
    <Svg {...p}>
      <path {...soft} d="M8 3.5c2.2 2.7 3.7 4.8 3.7 6.9a3.7 3.7 0 0 1-7.4 0C4.3 8.3 5.8 6.2 8 3.5z" />
      <path d="M8 3.5c2.2 2.7 3.7 4.8 3.7 6.9a3.7 3.7 0 0 1-7.4 0C4.3 8.3 5.8 6.2 8 3.5z" />
      <path {...soft} d="M11.5 20.5h8.3a1.6 1.6 0 0 0 .4-3.1 2 2 0 0 0-1.9-2.6 2 2 0 0 0-1.8-2.8c.2-1-.3-2.2-1.8-2.8.2 1.3-1 2.2-2.2 2.4" />
      <path d="M11.5 20.5h8.3a1.6 1.6 0 0 0 .4-3.1 2 2 0 0 0-1.9-2.6 2 2 0 0 0-1.8-2.8c.2-1-.3-2.2-1.8-2.8.2 1.3-1 2.2-2.2 2.4" />
    </Svg>
  );
}
