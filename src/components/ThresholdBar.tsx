/**
 * ThresholdBar — Progress bar with hatched diagonal remainder and 75% tick.
 * Used on Dashboard hero card (lime mode) and subject tiles (surface mode).
 */

import { clampBarWidth } from "@/utils/attendanceFormat";

interface ThresholdBarProps {
  attended: number;
  total: number;
  variant: "hero" | "safe" | "danger";
}

export function ThresholdBar({ attended, total, variant }: ThresholdBarProps) {
  const pctWidth = clampBarWidth(attended, total);
  const isHero = variant === "hero";

  return (
    <div className="w-full">
      <div
        className="relative flex items-center w-full"
        style={{ height: isHero ? "20px" : "14px" }}
      >
        <div
          className={`relative w-full overflow-hidden rounded-full ${
            isHero ? "bg-hatch-lime" : "bg-hatch-track"
          }`}
          style={{
            height: isHero ? "14px" : "8px",
            backgroundColor: isHero
              ? "rgba(16, 19, 10, 0.1)"
              : "var(--bg-track)",
          }}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${pctWidth.toFixed(1)}%`,
              backgroundColor: isHero
                ? "var(--text-on-lime)"
                : variant === "danger"
                ? "var(--color-danger)"
                : "var(--bar-safe-fill)",
            }}
          />
        </div>

        {/* 75% threshold vertical tick */}
        <div
          aria-hidden="true"
          className="absolute rounded-full pointer-events-none"
          style={{
            left: "75%",
            transform: "translateX(-50%)",
            width: isHero ? "3px" : "2px",
            height: isHero ? "18px" : "14px",
            backgroundColor: isHero ? "#FFFFFF" : "var(--bar-tick)",
          }}
        />
      </div>

      {isHero && (
        <div className="relative h-4 mt-1">
          <span
            className="absolute tabular-nums font-medium"
            style={{
              left: "75%",
              transform: "translateX(-50%)",
              fontSize: "13px",
              color: "var(--text-on-lime)",
            }}
          >
            75%
          </span>
        </div>
      )}
    </div>
  );
}
