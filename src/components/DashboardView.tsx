/**
 * DashboardView — Minimalist attendance overview matching docs/ui-reference/dashboard.png.
 */

import { useState, useMemo } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  Camera,
  PenLine,
  X,
} from "lucide-react";
import {
  isSafe,
  skipBuffer,
  recoveryNeeded,
  sessionsFromHours,
  overallOf,
} from "@/engine/attendance";
import {
  useEffectiveSubjects,
  useAppCatchUpQueue,
  type EffectiveSubject,
} from "@/hooks/useAttendanceStore";
import {
  formatPctTruncated,
  formatDateWithWeekday,
  formatSubjectDisplayName,
  truncatedThousandths,
} from "@/utils/attendanceFormat";
import { HeaderOverflowMenu } from "@/components/HeaderOverflowMenu";
import { ThresholdBar } from "@/components/ThresholdBar";

interface DashboardViewProps {
  todayDate: string;
  onOpenCatchUp?: () => void;
  onOpenSchedule?: () => void;
  onOpenSyncModal?: () => void;
  onOpenQuickEdit?: () => void;
  onOpenSimulator?: () => void;
}

type SortMode = "lowest" | "highest" | "name";

const SORT_LABELS: Record<SortMode, string> = {
  lowest: "Lowest first",
  highest: "Highest first",
  name: "Name A–Z",
};

export function DashboardView({
  todayDate,
  onOpenCatchUp,
  onOpenSchedule,
  onOpenSyncModal,
  onOpenQuickEdit,
  onOpenSimulator,
}: DashboardViewProps) {
  const subjects = useEffectiveSubjects();
  const catchUp = useAppCatchUpQueue(todayDate);

  const [sortMode, setSortMode] = useState<SortMode>("lowest");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [selectedSubject, setSelectedSubject] =
    useState<EffectiveSubject | null>(null);

  const sortedSubjects = useMemo(() => {
    if (!subjects) return [];
    const list = [...subjects];
    list.sort((a, b) => {
      if (sortMode === "name") {
        return formatSubjectDisplayName(a.name).localeCompare(
          formatSubjectDisplayName(b.name)
        );
      }
      const pctA = truncatedThousandths(a.attended, a.total);
      const pctB = truncatedThousandths(b.attended, b.total);
      return sortMode === "lowest" ? pctA - pctB : pctB - pctA;
    });
    return list;
  }, [subjects, sortMode]);

  if (!subjects) {
    return (
      <div className="space-y-4 pt-1">
        <div className="flex items-center justify-between">
          <div
            className="h-9 w-36 rounded-xl animate-pulse"
            style={{ backgroundColor: "var(--bg-card)" }}
          />
          <div
            className="h-11 w-11 rounded-full animate-pulse"
            style={{ backgroundColor: "var(--bg-raised)" }}
          />
        </div>
        <div
          className="h-52 animate-pulse"
          style={{
            backgroundColor: "var(--bg-card)",
            borderRadius: "var(--radius-hero)",
          }}
        />
        <div
          className="h-14 rounded-full animate-pulse"
          style={{ backgroundColor: "var(--bg-card)" }}
        />
        <div
          className="h-24 animate-pulse"
          style={{
            backgroundColor: "var(--bg-card)",
            borderRadius: "var(--radius-tile)",
          }}
        />
      </div>
    );
  }

  const overall = overallOf(subjects);
  const overallSafe = isSafe(overall.attended, overall.total);
  const overallBuf = skipBuffer(overall.attended, overall.total);
  const overallRec = recoveryNeeded(overall.attended, overall.total);
  const overallPctStr = formatPctTruncated(overall.attended, overall.total);
  const overallThousandths = truncatedThousandths(overall.attended, overall.total);
  const pointsDiff = (Math.abs(overallThousandths - 750) / 10).toFixed(1);

  const heroSubtitle =
    overall.total === 0
      ? "No classes logged yet · Sync ETLAB to begin"
      : overallSafe
      ? `${pointsDiff} points above the 75% line · Can skip ${overallBuf}h`
      : `${pointsDiff} points below the 75% line · Attend next ${overallRec}h`;

  const hasCatchUp = (catchUp?.length ?? 0) > 0;
  const oldestCatchUpDate = catchUp?.[0]?.date;

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex items-center justify-between">
        <h1
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-page-title)",
            lineHeight: 1.15,
            letterSpacing: "-0.02em",
            color: "var(--text-main)",
          }}
        >
          Dashboard
        </h1>

        <HeaderOverflowMenu
          items={[
            {
              label: "Sync ETLAB",
              Icon: Camera,
              onClick: () => onOpenSyncModal?.(),
            },
            {
              label: "Quick edit",
              Icon: PenLine,
              onClick: () => onOpenQuickEdit?.(),
            },
          ]}
        />
      </header>

      {/* Single Lime Hero Card */}
      <section
        className="p-6 space-y-4"
        style={{
          backgroundColor: "var(--accent-lime)",
          color: "var(--text-on-lime)",
          borderRadius: "var(--radius-hero)",
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[16px] font-medium">Overall attendance</span>
          <button
            type="button"
            aria-label="Open leave simulator"
            onClick={() => onOpenSimulator?.()}
            className="flex items-center justify-center rounded-full transition-opacity active:opacity-75"
            style={{
              width: "40px",
              height: "40px",
              border: "1.5px solid rgba(16, 19, 10, 0.55)",
              color: "var(--text-on-lime)",
            }}
          >
            <ArrowUpRight size={20} strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex items-baseline tabular-nums">
          <span
            className="font-extrabold tracking-tight"
            style={{
              fontSize: "var(--text-hero)",
              lineHeight: 0.95,
              letterSpacing: "-0.03em",
            }}
          >
            {overallPctStr}
          </span>
          <span
            className="font-extrabold ml-0.5"
            style={{
              fontSize: "clamp(28px, 8vw, 38px)",
              lineHeight: 1,
            }}
          >
            %
          </span>
        </div>

        <p className="text-[14px] font-medium leading-snug">{heroSubtitle}</p>

        <ThresholdBar
          attended={overall.attended}
          total={overall.total}
          variant="hero"
        />
      </section>

      {/* Log Banner (full pill) */}
      {catchUp && (
        <div>
          {hasCatchUp ? (
            <div
              className="flex items-center justify-between gap-3 pl-4 pr-2 py-2 rounded-full"
              style={{
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
                minHeight: "52px",
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: "var(--color-warning)" }}
                />
                <span
                  className="text-[13px] font-medium truncate"
                  style={{ color: "var(--text-main)" }}
                >
                  {catchUp.length}{" "}
                  {catchUp.length === 1 ? "day needs" : "days need"} logging
                  {oldestCatchUpDate
                    ? ` · ${formatDateWithWeekday(oldestCatchUpDate)}`
                    : ""}
                </span>
              </div>

              <button
                type="button"
                onClick={onOpenCatchUp}
                className="px-4 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-opacity active:opacity-80"
                style={{
                  minHeight: "40px",
                  backgroundColor: "var(--accent-lime)",
                  color: "var(--text-on-lime)",
                }}
              >
                Log now
              </button>
            </div>
          ) : (
            <div
              className="flex items-center justify-between gap-3 pl-4 pr-2 py-2 rounded-full"
              style={{
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
                minHeight: "52px",
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: "var(--color-success)" }}
                />
                <span
                  className="text-[13px] font-medium truncate"
                  style={{ color: "var(--text-main)" }}
                >
                  All classes logged through{" "}
                  {formatDateWithWeekday(todayDate)}
                </span>
              </div>

              <button
                type="button"
                onClick={onOpenSchedule}
                className="px-4 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-opacity active:opacity-80"
                style={{
                  minHeight: "40px",
                  backgroundColor: "var(--bg-card)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              >
                Schedule
              </button>
            </div>
          )}
        </div>
      )}

      {/* Subjects Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2
            className="font-bold tracking-tight"
            style={{
              fontSize: "var(--text-heading)",
              color: "var(--text-main)",
            }}
          >
            Subjects
          </h2>

          <div className="relative">
            <button
              type="button"
              onClick={() => setSortMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 rounded-full text-[13px] font-medium transition-opacity active:opacity-80"
              style={{
                minHeight: "36px",
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
                color: "var(--text-main)",
              }}
            >
              <span>{SORT_LABELS[sortMode]}</span>
              <ChevronDown size={15} strokeWidth={1.75} />
            </button>

            {sortMenuOpen && (
              <div
                className="absolute right-0 mt-1.5 w-40 py-1 z-30"
                style={{
                  backgroundColor: "var(--bg-card)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: "18px",
                }}
              >
                {(Object.keys(SORT_LABELS) as SortMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setSortMode(mode);
                      setSortMenuOpen(false);
                    }}
                    className="w-full text-left px-3.5 text-[13px] font-medium"
                    style={{
                      minHeight: "40px",
                      color:
                        sortMode === mode
                          ? "var(--text-main)"
                          : "var(--text-secondary)",
                    }}
                  >
                    {SORT_LABELS[mode]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {sortedSubjects.length === 0 ? (
          <div
            className="p-6 text-center"
            style={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-tile)",
            }}
          >
            <p
              className="text-[14px]"
              style={{ color: "var(--text-secondary)" }}
            >
              No subjects yet. Open the menu above to sync ETLAB or enter
              numbers manually.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {sortedSubjects.map((s) => {
              const subSafe = isSafe(s.attended, s.total);
              const subBuf = skipBuffer(s.attended, s.total);
              const subRec = recoveryNeeded(s.attended, s.total);
              const subPct = formatPctTruncated(s.attended, s.total);
              const sessions =
                s.kind === "lab"
                  ? sessionsFromHours(subBuf, Math.max(1, s.hoursPerSession))
                  : subBuf;

              const statusText = !subSafe
                ? `Attend next ${subRec}h`
                : s.total === 0
                ? "No classes yet"
                : s.kind === "lab"
                ? `Can skip ${sessions} ${
                    sessions === 1 ? "session" : "sessions"
                  } · ${subBuf}h`
                : `Can skip ${subBuf}h`;

              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedSubject(s)}
                    className="w-full text-left p-4 space-y-2.5 transition-opacity active:opacity-85"
                    style={{
                      borderRadius: "var(--radius-tile)",
                      backgroundColor: subSafe
                        ? "var(--bg-card)"
                        : "var(--color-danger-surface)",
                      border: subSafe
                        ? "1px solid var(--border-hairline)"
                        : "1px solid var(--color-danger-border)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className="font-medium leading-snug truncate"
                          style={{
                            fontSize: "var(--text-row)",
                            color: "var(--text-main)",
                          }}
                        >
                          {formatSubjectDisplayName(s.name)}
                        </p>
                        <p
                          className="leading-snug"
                          style={{
                            fontSize: "var(--text-secondary-size)",
                            color: subSafe
                              ? "var(--text-secondary)"
                              : "var(--color-danger)",
                          }}
                        >
                          {statusText}
                        </p>
                      </div>

                      <span
                        className="font-semibold tabular-nums whitespace-nowrap shrink-0"
                        style={{
                          fontSize: "var(--text-key)",
                          color: subSafe
                            ? "var(--text-main)"
                            : "var(--color-danger)",
                        }}
                      >
                        {subPct}%
                      </span>
                    </div>

                    <ThresholdBar
                      attended={s.attended}
                      total={s.total}
                      variant={subSafe ? "safe" : "danger"}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Subject Detail Sheet (keeps cards crisp while preserving exact numbers) */}
      {selectedSubject && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setSelectedSubject(null)}
        >
          <div
            className="w-full max-w-[440px] p-6 space-y-4"
            style={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-hero)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p
                  className="text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {selectedSubject.code}
                  {selectedSubject.slotLetter
                    ? ` · Slot ${selectedSubject.slotLetter}`
                    : ""}
                  {selectedSubject.kind === "lab"
                    ? ` · Lab ${selectedSubject.hoursPerSession}h`
                    : ""}
                </p>
                <h3
                  className="font-bold leading-snug"
                  style={{
                    fontSize: "var(--text-heading)",
                    color: "var(--text-main)",
                  }}
                >
                  {formatSubjectDisplayName(selectedSubject.name)}
                </h3>
              </div>

              <button
                type="button"
                aria-label="Close subject details"
                onClick={() => setSelectedSubject(null)}
                className="flex items-center justify-center rounded-full shrink-0"
                style={{
                  width: "44px",
                  height: "44px",
                  backgroundColor: "var(--bg-raised)",
                  color: "var(--text-main)",
                }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>

            <div
              className="divide-y"
              style={{
                backgroundColor: "var(--bg-raised)",
                borderRadius: "var(--radius-tile)",
                borderColor: "var(--divider-inset)",
              }}
            >
              <div
                className="flex items-center justify-between px-4"
                style={{ minHeight: "52px" }}
              >
                <span
                  className="text-[14px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Attended / Total
                </span>
                <span className="text-[16px] font-semibold tabular-nums">
                  {selectedSubject.attended} / {selectedSubject.total} hrs
                </span>
              </div>
              <div
                className="flex items-center justify-between px-4"
                style={{
                  minHeight: "52px",
                  borderTop: "1px solid var(--divider-inset)",
                }}
              >
                <span
                  className="text-[14px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ETLAB anchor
                </span>
                <span className="text-[14px] font-medium tabular-nums">
                  {selectedSubject.anchorAttended} / {selectedSubject.anchorTotal}{" "}
                  as of {formatDateWithWeekday(selectedSubject.asOfDate)}
                </span>
              </div>
              {selectedSubject.overlayTotal > 0 && (
                <div
                  className="flex items-center justify-between px-4"
                  style={{
                    minHeight: "52px",
                    borderTop: "1px solid var(--divider-inset)",
                  }}
                >
                  <span
                    className="text-[14px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Local log overlay
                  </span>
                  <span className="text-[14px] font-medium tabular-nums">
                    +{selectedSubject.overlayAttended} / +
                    {selectedSubject.overlayTotal} hrs
                  </span>
                </div>
              )}
              {selectedSubject.creditWise && (
                <div
                  className="flex items-center justify-between px-4"
                  style={{
                    minHeight: "52px",
                    borderTop: "1px solid var(--divider-inset)",
                  }}
                >
                  <span
                    className="text-[14px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Credit-wise
                  </span>
                  <span className="text-[14px] font-medium tabular-nums">
                    {selectedSubject.creditWise}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
