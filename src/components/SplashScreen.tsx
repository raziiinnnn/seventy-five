/**
 * SplashScreen — Minimalist theme-aware launch screen.
 * Displays the BrandMark and "seventy-five" wordmark on the current theme's
 * background for at most ~1 second once hydrated, then fades out in 200ms.
 */

import { useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";

interface SplashScreenProps {
  ready: boolean;
}

export function SplashScreen({ ready }: SplashScreenProps) {
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!ready) return;

    const holdTimer = window.setTimeout(() => {
      setFading(true);
    }, 650);

    const removeTimer = window.setTimeout(() => {
      setGone(true);
    }, 870);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(removeTimer);
    };
  }, [ready]);

  if (gone) return null;

  return (
    <div
      aria-hidden={fading}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center transition-opacity duration-200 ease-out"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--text-main)",
        opacity: fading ? 0 : 1,
        pointerEvents: fading ? "none" : "auto",
      }}
    >
      <div className="flex flex-col items-center gap-6">
        <BrandMark size={108} />
        <span
          className="font-bold tracking-tight"
          style={{
            fontSize: "28px",
            lineHeight: 1.1,
            letterSpacing: "-0.02em",
            color: "var(--text-main)",
          }}
        >
          seventy-five
        </span>
      </div>
    </div>
  );
}
