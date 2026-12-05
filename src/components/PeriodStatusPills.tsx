/**
 * Shared 4-state period status pill selector (`present | absent | dl | cancelled`)
 * used by CatchUpModal.
 */

import type { PeriodEvent } from "@/engine/types2";

const PILL_STYLES: Record<
  PeriodEvent,
  { label: string; bg: string; color: string }
> = {
  present: {
    label: "Present",
    bg: "var(--lime-present-tint)",
    color: "var(--lime-present-text)",
  },
  absent: {
    label: "Absent",
    bg: "var(--color-danger-pill-bg)",
    color: "var(--color-danger-pill-text)",
  },
  dl: {
    label: "DL",
    bg: "var(--calendar-selected-bg)",
    color: "var(--calendar-selected-text)",
  },
  cancelled: {
    label: "Off",
    bg: "var(--bg-card)",
    color: "var(--text-main)",
  },
};

const ORDER: PeriodEvent[] = ["present", "absent", "dl", "cancelled"];

export function PeriodStatusPills({
  value,
  onChange,
  disabled = false,
}: {
  value: PeriodEvent;
  onChange: (next: PeriodEvent) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {ORDER.map((status) => {
        const active = value === status;
        const meta = PILL_STYLES[status];
        return (
          <button
            key={status}
            type="button"
            disabled={disabled}
            onClick={() => onChange(status)}
            className="rounded-full text-[13px] font-semibold transition-colors disabled:opacity-50"
            style={{
              minHeight: "38px",
              backgroundColor: active ? meta.bg : "var(--bg-card)",
              color: active ? meta.color : "var(--text-secondary)",
              border: active
                ? "1px solid transparent"
                : "1px solid var(--border-hairline)",
            }}
          >
            {meta.label}
          </button>
        );
      })}
    </div>
  );
}
