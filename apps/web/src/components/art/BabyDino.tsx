// The Our Baby mascot: a small round sauropod hatchling.

export function BabyDino({ size = 64, sleepy = false, className }: { size?: number; sleepy?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      {/* tail */}
      <path d="M45 50c6 1 10-1 13-5-1 5-5 9-12 9z" fill="var(--dino-body)" />
      {/* body */}
      <ellipse cx="32" cy="49" rx="16" ry="11.5" fill="var(--dino-body)" />
      <ellipse cx="32" cy="51.5" rx="9" ry="7" fill="var(--dino-belly)" />
      {/* feet */}
      <ellipse cx="22.5" cy="59.5" rx="4.5" ry="2.6" fill="var(--dino-spot)" />
      <ellipse cx="41.5" cy="59.5" rx="4.5" ry="2.6" fill="var(--dino-spot)" />
      {/* back plates */}
      <path d="M25 13.5 28.5 6l3.5 7.5zM31.5 12.5 35.5 4.5l3.5 8zM38 15l4-6.5 2.5 8z" fill="var(--dino-spot)" />
      {/* head */}
      <circle cx="32" cy="29" r="18" fill="var(--dino-body)" />
      <circle cx="44" cy="19.5" r="2.2" fill="var(--dino-spot)" />
      <circle cx="19.5" cy="20.5" r="1.6" fill="var(--dino-spot)" />
      <circle cx="47" cy="25" r="1.3" fill="var(--dino-spot)" />
      {/* face */}
      {sleepy ? (
        <g stroke="var(--dino-eye)" strokeWidth="2" strokeLinecap="round" fill="none">
          <path d="M22.5 29.5q2.5 2.4 5 0M36.5 29.5q2.5 2.4 5 0" />
        </g>
      ) : (
        <g>
          <circle cx="25" cy="29" r="3" fill="var(--dino-eye)" />
          <circle cx="39" cy="29" r="3" fill="var(--dino-eye)" />
          <circle cx="26" cy="28" r="1" fill="#fff" />
          <circle cx="40" cy="28" r="1" fill="#fff" />
        </g>
      )}
      <circle cx="20.5" cy="35" r="3" fill="var(--dino-cheek)" opacity="0.7" />
      <circle cx="43.5" cy="35" r="3" fill="var(--dino-cheek)" opacity="0.7" />
      <path d="M29 36q3 3 6 0" stroke="var(--dino-eye)" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function LeafSprig({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 24" className={className} aria-hidden focusable="false" fill="none">
      <path d="M2 18C14 16 28 12 46 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M14 15.5c-1-4 1-8 5-9-0.5 4-2 7-5 9z" fill="currentColor" opacity="0.5" />
      <path d="M24 12.5c0-4 3-7.5 7-8-1 4-3.5 6.5-7 8z" fill="currentColor" opacity="0.65" />
      <path d="M22 13.5c3.5 1.5 7.5 1 10-1.5-4-1-7.5-.5-10 1.5z" fill="currentColor" opacity="0.4" />
      <path d="M34 8.5c1-3.5 4-6 7.5-6-1.5 3.5-4 5.5-7.5 6z" fill="currentColor" opacity="0.8" />
    </svg>
  );
}
