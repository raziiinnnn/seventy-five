/**
 * RecoveryPlanPanel — Target-oriented recovery projection panel inside Planner.
 *
 * Uses pure calculations from `src/engine/recoveryPlan.ts`, strictly adheres to
 * `docs/ui-reference/DESIGN.md` tokens, and restricts lime `#C9F25A` to the
 * single pinned answer card.
 */

import { useState, useMemo } from "react";
import { ChevronRight, X } from "lucide-react";
import { isSafe } from "@/engine/attendance";
import { buildRecoveryPlan } from "@/engine/recoveryPlan";
import type { CalendarOverrides, Timetable } from "@/engine/types2";
import type { Subject } from "@/engine/types";
import { useTheme } from "@/theme/ThemeProvider";
import {
  formatDateWithWeekday,
  formatSubjectDisplayName,
} from "@/utils/attendanceFormat";

export type TargetPreset = 75 | 80 | 85 | 90;
const TARGET_PRESETS: readonly TargetPreset[] = [75, 80, 85, 90];

interface RecoveryPlanPanelProps {
  subjects: Subject[];
  todayDate: string;
  timetable: Timetable;
  overrides: CalendarOverrides;
  loggedDates: ReadonlySet<string>;
  targetPercent: TargetPreset;
  onChangeTargetPercent: (next: TargetPreset) => void;
  targetDate: string | null;
  onChangeTargetDate: (next: string | null) => void;
}

export function RecoveryPlanPanel({
  subjects,
  todayDate,
  timetable,
  overrides,
  loggedDates,
  targetPercent,
  onChangeTargetPercent,
  targetDate,
  onChangeTargetDate,
}: RecoveryPlanPanelProps) {
  const { resolvedTheme } = useTheme();
  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [draftDate, setDraftDate] = useState<string>(targetDate ?? todayDate);

  const plan = useMemo(() => {
    return buildRecoveryPlan(
      subjects,
      targetPercent,
      todayDate,
      timetable,
      overrides,
      {
        loggedDates,
        ...(targetDate ? { targetDate } : {}),
      }
    );
  }, [subjects, targetPercent, todayDate, timetable, overrides, loggedDates, targetDate]);

  const neutralTileBg =
    resolvedTheme === "dark" ? "var(--bg-raised)" : "var(--bg-card)";

  // Answer card copy
  const { overall, earliest, byDate } = plan;
  const overallSafe75 = isSafe(overall.attended, overall.total);

  let cardLabel: string;
  let cardValue: string;
  let cardSubtitle: string;

  if (byDate) {
    cardLabel = `By ${formatDateWithWeekday(byDate.targetDate)}`;
    if (byDate.hoursNeeded === 0) {
      cardValue = "Already on target";
      cardSubtitle = `Currently ${overall.currentPercentage}% · ${byDate.availableHours}h upcoming`;
    } else if (byDate.achievable) {
      cardValue = `Attend ${byDate.hoursNeeded} of ${byDate.availableHours}h`;
      cardSubtitle = `Reaches ${byDate.projectedPercentage}% · ${byDate.spareHours}h spare`;
    } else {
      cardValue = `Max ${byDate.maxReachablePercentage}%`;
      cardSubtitle = `Attend all ${byDate.availableHours}h · ${byDate.shortfallPoints}% short of ${targetPercent}%`;
    }
  } else {
    cardLabel =
      targetPercent === 75 && !overallSafe75
        ? "Back above 75%"
        : `To reach ${targetPercent}%`;

    if (earliest.hoursNeeded === 0) {
      cardValue = "Already on track";
      cardSubtitle = `Currently ${overall.currentPercentage}% overall`;
    } else if (!earliest.reachableWithinCap || !earliest.reachedDate) {
      cardValue = "180+ days";
      cardSubtitle = `Attend ${earliest.hoursNeeded}h consecutively`;
    } else {
      const dayWord =
        earliest.workingDaysNeeded === 1 ? "working day" : "working days";
      cardValue = `${earliest.workingDaysNeeded} ${dayWord}`;
      cardSubtitle = `Attend ${earliest.hoursNeeded}h · reaches ${earliest.projectedPercentage}% by ${formatDateWithWeekday(
        earliest.reachedDate
      )}`;
    }
  }

  function openDateSheet() {
    setDraftDate(targetDate ?? todayDate);
    setDateSheetOpen(true);
  }

  function handleApplyDate() {
    if (/^\d{4}-\d{2}-\d{2}$/.test(draftDate) && draftDate >= todayDate) {
      onChangeTargetDate(draftDate);
    }
    setDateSheetOpen(false);
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Pinned Lime Answer Card (32px hero radius) */}
      <section
        className="sticky top-3 z-20 p-5 space-y-1.5"
        style={{
          backgroundColor: "var(--accent-lime)",
          color: "var(--text-on-lime)",
          borderRadius: "var(--radius-hero)",
        }}
      >
        <p className="text-[14px] font-semibold leading-snug">{cardLabel}</p>
        <p
          className="font-extrabold tracking-tight tabular-nums leading-tight"
          style={{
            fontSize: "clamp(28px, 8vw, 34px)",
            letterSpacing: "-0.02em",
          }}
        >
          {cardValue}
        </p>
        <p className="text-[13px] font-medium leading-snug tabular-nums">
          {cardSubtitle}
        </p>
      </section>

      {/* Your Target Controls */}
      <section className="space-y-3">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          Your target
        </h2>

        {/* 4-option monochrome percentage pill selector (NOT lime) */}
        <div
          className="grid grid-cols-4 gap-2"
          role="radiogroup"
          aria-label="Target attendance percentage"
        >
          {TARGET_PRESETS.map((preset) => {
            const active = targetPercent === preset;
            return (
              <button
                key={preset}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChangeTargetPercent(preset)}
                className="rounded-full text-[15px] font-semibold tabular-nums transition-colors"
                style={{
                  minHeight: "44px",
                  backgroundColor: active
                    ? "var(--calendar-selected-bg)"
                    : neutralTileBg,
                  color: active
                    ? "var(--calendar-selected-text)"
                    : "var(--text-main)",
                }}
              >
                {preset}%
              </button>
            );
          })}
        </div>

        {/* Target date selector row (8px gap below pills) */}
        <div
          className="flex items-center justify-between gap-3 px-4"
          style={{
            minHeight: "56px",
            marginTop: "8px",
            borderRadius: "var(--radius-tile)",
            backgroundColor: neutralTileBg,
          }}
        >
          <span
            className="font-medium"
            style={{
              fontSize: "var(--text-row)",
              color: "var(--text-main)",
            }}
          >
            Target date
          </span>

          <div className="flex items-center gap-3 shrink-0">
            {targetDate && (
              <button
                type="button"
                onClick={() => onChangeTargetDate(null)}
                className="text-[13px] font-medium py-1 px-2 rounded-full transition-opacity active:opacity-75"
                style={{ color: "var(--text-secondary)" }}
              >
                Clear
              </button>
            )}

            <button
              type="button"
              onClick={openDateSheet}
              className="inline-flex items-center gap-1 py-2 text-[15px] font-medium tabular-nums transition-opacity active:opacity-75"
              style={{
                minHeight: "44px",
                color: targetDate
                  ? "var(--text-main)"
                  : "var(--text-secondary)",
              }}
            >
              <span>
                {targetDate
                  ? formatDateWithWeekday(targetDate)
                  : "Earliest"}
              </span>
              <ChevronRight size={16} strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </section>

      {/* Subject Recovery List */}
      <section className="space-y-3">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          Subject recovery
        </h2>

        {plan.subjects.length === 0 ? (
          <div
            className="flex flex-col justify-center px-4 py-3.5"
            style={{
              minHeight: "72px",
              borderRadius: "var(--radius-tile)",
              backgroundColor: neutralTileBg,
            }}
          >
            <p
              className="font-medium"
              style={{
                fontSize: "var(--text-row)",
                color: "var(--text-main)",
              }}
            >
              All subjects on target
            </p>
            <p
              style={{
                fontSize: "var(--text-secondary-size)",
                color: "var(--text-secondary)",
              }}
            >
              Every subject is at or above {targetPercent}%
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {plan.subjects.map((item) => {
              const subtitle = !item.hasScheduledSlots
                ? "No upcoming slots scheduled"
                : !item.reachableWithinCap || !item.reachedDate
                ? `Needs ${item.hoursNeeded}h consecutive attendance`
                : item.isAtRisk
                ? `Safe by ${formatDateWithWeekday(item.reachedDate)}`
                : `Hits ${item.goalPercent}% by ${formatDateWithWeekday(
                    item.reachedDate
                  )}`;

              return (
                <li
                  key={item.subjectId}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                  style={{
                    minHeight: "72px",
                    borderRadius: "var(--radius-tile)",
                    backgroundColor: item.isAtRisk
                      ? "var(--color-danger-surface)"
                      : neutralTileBg,
                    border: item.isAtRisk
                      ? "1px solid var(--color-danger-border)"
                      : "none",
                  }}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p
                      className="font-medium truncate"
                      style={{
                        fontSize: "var(--text-row)",
                        color: "var(--text-main)",
                      }}
                    >
                      {formatSubjectDisplayName(item.name)}
                    </p>
                    <p
                      className="truncate"
                      style={{
                        fontSize: "var(--text-secondary-size)",
                        color: item.isAtRisk
                          ? "var(--color-danger)"
                          : "var(--text-secondary)",
                      }}
                    >
                      {subtitle}
                    </p>
                  </div>

                  <div className="text-right tabular-nums whitespace-nowrap shrink-0 space-y-0.5">
                    <p
                      className="font-semibold leading-tight"
                      style={{
                        fontSize: "var(--text-key)",
                        color: item.isAtRisk
                          ? "var(--color-danger)"
                          : "var(--text-main)",
                      }}
                    >
                      +{item.hoursNeeded}h
                    </p>
                    <p
                      className="leading-tight"
                      style={{
                        fontSize: "var(--text-secondary-size)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      now {item.currentPercentage}%
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Target Date Picker Sheet (future dates only) */}
      {dateSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setDateSheetOpen(false)}
        >
          <div
            className="w-full max-w-[420px] p-6 space-y-4"
            style={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-hero)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3
                  className="font-bold"
                  style={{ fontSize: "var(--text-heading)" }}
                >
                  Target date
                </h3>
                <p
                  className="text-[13px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Check how much attendance is needed by a deadline
                </p>
              </div>
              <button
                type="button"
                aria-label="Close target date picker"
                onClick={() => setDateSheetOpen(false)}
                className="flex items-center justify-center rounded-full shrink-0"
                style={{
                  width: "44px",
                  height: "44px",
                  backgroundColor: "var(--bg-raised)",
                }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>

            <input
              type="date"
              aria-label="Select future target date"
              min={todayDate}
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              className="w-full rounded-2xl px-4 text-[16px] font-medium tabular-nums focus:outline-none"
              style={{
                minHeight: "52px",
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
                color: "var(--text-main)",
              }}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onChangeTargetDate(null);
                  setDateSheetOpen(false);
                }}
                className="rounded-full text-[15px] font-semibold"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--bg-raised)",
                  color: "var(--text-main)",
                }}
              >
                Use earliest
              </button>
              <button
                type="button"
                onClick={handleApplyDate}
                disabled={!draftDate || draftDate < todayDate}
                className="rounded-full text-[15px] font-semibold disabled:opacity-40"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--calendar-selected-bg)",
                  color: "var(--calendar-selected-text)",
                }}
              >
                Apply date
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
