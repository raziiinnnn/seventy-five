/**
 * BrandMark — 270-degree lime ring with rounded ends and a thick tick
 * crossing at the 75% (9 o'clock) position. Readable down to 48px.
 */

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 96, className = "" }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="seventy-five mark"
    >
      {/* 270-degree lime ring: starts at 12 o'clock (50, 16) clockwise to 9 o'clock (16, 50) */}
      <path
        d="M 50 16 A 34 34 0 1 1 16 50"
        stroke="var(--accent-lime)"
        strokeWidth="12"
        strokeLinecap="round"
      />
      {/* Thick horizontal tick crossing the ring at 9 o'clock */}
      <line
        x1="6"
        y1="50"
        x2="27"
        y2="50"
        stroke="var(--text-main)"
        strokeWidth="8"
        strokeLinecap="round"
      />
    </svg>
  );
}
