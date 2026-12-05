/**
 * HeaderOverflowMenu — Circular "..." overflow button (44pt target)
 * used on Dashboard, Schedule, Simulator, and Duty leave headers.
 */

import { useState, useRef, useEffect } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";

export interface OverflowMenuItem {
  label: string;
  Icon?: LucideIcon;
  onClick: () => void;
  danger?: boolean;
}

export function HeaderOverflowMenu({ items }: { items: OverflowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="More actions"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-center rounded-full transition-opacity active:opacity-75"
        style={{
          width: "44px",
          height: "44px",
          backgroundColor: "var(--bg-raised)",
          border: "1px solid var(--border-hairline)",
          color: "var(--text-main)",
        }}
      >
        <MoreHorizontal size={20} strokeWidth={1.75} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-48 py-1.5 z-40"
          style={{
            backgroundColor: "var(--bg-card)",
            border: "1px solid var(--border-hairline)",
            borderRadius: "20px",
          }}
        >
          {items.map((item) => {
            const Icon = item.Icon;
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className="w-full flex items-center gap-2.5 px-4 text-left text-[14px] font-medium transition-opacity hover:opacity-80"
                style={{
                  minHeight: "44px",
                  color: item.danger
                    ? "var(--color-danger)"
                    : "var(--text-main)",
                }}
              >
                {Icon && <Icon size={17} strokeWidth={1.75} />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
