// Woodland header illustration: layered hills, pines, a parent sauropod with
// its little one, and a sun that becomes a moon in the Night theme. Colours
// come from --scene-* variables so it re-themes without re-rendering.

function Pine({ x, y, h, dark = false }: { x: number; y: number; h: number; dark?: boolean }) {
  const w = h * 0.52;
  const fill = dark ? "var(--scene-pine-dark)" : "var(--scene-pine)";
  return (
    <g fill={fill}>
      <path d={`M${x} ${y - h} L${x + w * 0.36} ${y - h * 0.62} L${x - w * 0.36} ${y - h * 0.62} Z`} />
      <path d={`M${x} ${y - h * 0.8} L${x + w * 0.46} ${y - h * 0.34} L${x - w * 0.46} ${y - h * 0.34} Z`} />
      <path d={`M${x} ${y - h * 0.56} L${x + w * 0.5} ${y - h * 0.08} L${x - w * 0.5} ${y - h * 0.08} Z`} />
      <rect x={x - h * 0.03} y={y - h * 0.1} width={h * 0.06} height={h * 0.1} />
    </g>
  );
}

const SAUROPOD =
  "M0 41C10 39 20 30 30 26C38 20 50 19 57 24C61 18 63 10 66 5C68 2 73 1 75 4C77 6 75 9 72 8.5C70 9 69 11 68.5 14C67.5 20 66 27 64 33L64 50L59 50L58.5 39L41 39.5L41 50L36 50L35 39C26 38 12 42 0 41Z";

/**
 * `sky={false}` leaves the sky out, so the hills can sit on a page that paints its own sky.
 * `orb={false}` also leaves out the sun or moon, for copies set side by side.
 */
export function ForestScene({ className, sky = true, orb = true }: { className?: string; sky?: boolean; orb?: boolean }) {
  return (
    <svg viewBox="0 0 400 170" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="fs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--scene-sky-top)" />
          <stop offset="1" stopColor="var(--scene-sky-bottom)" />
        </linearGradient>
        <radialGradient id="fs-glow">
          <stop offset="0" stopColor="var(--scene-orb-glow)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--scene-orb-glow)" stopOpacity="0" />
        </radialGradient>
      </defs>
      {sky && <rect width="400" height="170" fill="url(#fs-sky)" />}
      {orb && <circle cx="318" cy="46" r="46" fill="url(#fs-glow)" />}
      {orb && <circle cx="318" cy="46" r="17" fill="var(--scene-orb)" />}
      <g fill="var(--scene-star)">
        <circle cx="42" cy="26" r="1.2" />
        <circle cx="96" cy="14" r="0.9" />
        <circle cx="150" cy="36" r="1.1" />
        <circle cx="214" cy="18" r="0.8" />
        <circle cx="262" cy="30" r="1" />
        <circle cx="372" cy="20" r="0.9" />
        <circle cx="20" cy="58" r="0.8" />
      </g>
      <path fill="var(--scene-far)" d="M0 104 L48 70 L84 92 L132 52 L182 96 L226 74 L270 100 L318 66 L362 92 L400 78 V170 H0Z" />
      <path
        fill="var(--scene-mid)"
        d="M0 124 C40 108 76 112 110 118 C150 125 176 104 214 106 C256 108 280 124 322 118 C356 113 380 108 400 112 V170 H0Z"
      />
      {/* parent and little sauropod walking on the middle ridge */}
      <g fill="var(--scene-dino)">
        <path d={SAUROPOD} transform="translate(196 72) scale(0.68)" />
        <path d={SAUROPOD} transform="translate(252 92) scale(0.34)" />
      </g>
      <Pine x={22} y={150} h={58} dark />
      <Pine x={52} y={152} h={44} />
      <Pine x={354} y={150} h={62} dark />
      <Pine x={382} y={154} h={46} />
      <Pine x={330} y={156} h={36} />
      <Pine x={78} y={156} h={30} dark />
      <path
        fill="var(--scene-near)"
        d="M0 150 C46 140 92 146 140 150 C196 155 236 142 286 144 C334 146 366 152 400 146 V170 H0Z"
      />
      <path fill="var(--scene-ground)" d="M0 162 C80 156 160 160 220 162 C290 164 350 158 400 160 V170 H0Z" />
    </svg>
  );
}
