/**
 * CatchUpModal — Interactive Lazy Catch-Up Queue Modal.
 *
 * Whole-day shortcuts ("Attended all", "Absent all", "Mark as holiday")
 * are two-click: they update only local staged draft state on screen so an
 * accidental tap can be reversed before clicking "Save day & next".
 */

import { useState, useMemo } from "react";
import {
  X,
  CheckCircle2,
  XCircle,
  CalendarOff,
  AlertTriangle,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { useAppCatchUpQueue, useSubjects } from "@/hooks/useAttendanceStore";
import { saveDayAttendanceLogs, setDateOverride } from "@/db/logActions";
import type { PeriodEvent } from "@/engine/types2";
import {
  formatDateWithWeekday,
  formatSubjectDisplayName,
} from "@/utils/attendanceFormat";
import { PeriodStatusPills } from "@/components/PeriodStatusPills";

interface CatchUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  todayDate: string;
}

interface DayDraft {
  statuses: Record<number, PeriodEvent>;
  isHoliday: boolean;
}

export function CatchUpModal({ isOpen, onClose, todayDate }: CatchUpModalProps) {
  const queue = useAppCatchUpQueue(todayDate);
  const subjects = useSubjects();

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [draftByDate, setDraftByDate] = useState<Record<string, DayDraft>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { subjectById, subjectByCode } = useMemo(() => {
    const byId = new Map<string, NonNullable<typeof subjects>[number]>();
    const byCode = new Map<string, NonNullable<typeof subjects>[number]>();
    for (const s of subjects ?? []) {
      byId.set(s.id, s);
      byCode.set(s.code.toUpperCase(), s);
    }
    return { subjectById: byId, subjectByCode: byCode };
  }, [subjects]);

  if (!isOpen) return null;

  const activeEntry =
    queue && queue.length > 0
      ? queue.find((entry) => entry.date === selectedDate) ?? queue[0]!
      : null;

  const activeDraft: DayDraft = activeEntry
    ? draftByDate[activeEntry.date] ?? { statuses: {}, isHoliday: false }
    : { statuses: {}, isHoliday: false };

  function resolveSubject(rawId: string) {
    return subjectById.get(rawId) ?? subjectByCode.get(rawId.toUpperCase());
  }

  function getStatus(idx: number): PeriodEvent {
    return activeDraft.statuses[idx] ?? "present";
  }

  function setStatus(idx: number, status: PeriodEvent) {
    if (!activeEntry) return;
    const dateKey = activeEntry.date;
    setDraftByDate((prev) => {
      const curr = prev[dateKey] ?? { statuses: {}, isHoliday: false };
      return {
        ...prev,
        [dateKey]: {
          isHoliday: false,
          statuses: { ...curr.statuses, [idx]: status },
        },
      };
    });
    setError(null);
  }

  function handleStageAll(status: "present" | "absent") {
    if (!activeEntry || saving) return;
    const dateKey = activeEntry.date;
    const nextStatuses: Record<number, PeriodEvent> = {};
    activeEntry.periods.forEach((_, idx) => {
      nextStatuses[idx] = status;
    });
    setDraftByDate((prev) => ({
      ...prev,
      [dateKey]: {
        isHoliday: false,
        statuses: nextStatuses,
      },
    }));
    setError(null);
  }

  function handleToggleStageHoliday() {
    if (!activeEntry || saving) return;
    const dateKey = activeEntry.date;
    setDraftByDate((prev) => {
      const curr = prev[dateKey] ?? { statuses: {}, isHoliday: false };
      return {
        ...prev,
        [dateKey]: {
          ...curr,
          isHoliday: !curr.isHoliday,
        },
      };
    });
    setError(null);
  }

  async function handleSaveAndNext() {
    if (!activeEntry || saving) return;
    setSaving(true);
    setError(null);
    const dateKey = activeEntry.date;

    try {
      if (activeDraft.isHoliday) {
        await setDateOverride(dateKey, {
          kind: "holiday",
          reason: "Holiday",
        });
      } else {
        const entries = activeEntry.periods.map((p, idx) => {
          const resolved = resolveSubject(p.subjectId);
          return {
            period: p.period,
            subjectId: resolved?.id ?? p.subjectId,
            hours: p.hours,
            status: getStatus(idx),
          };
        });
        await saveDayAttendanceLogs(dateKey, entries);
      }

      setDraftByDate((prev) => {
        const copy = { ...prev };
        delete copy[dateKey];
        return copy;
      });
      setSelectedDate(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save catch-up day."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    setSelectedDate(null);
    setDraftByDate({});
    setError(null);
    onClose();
  }

  const allPresentStaged =
    !activeDraft.isHoliday &&
    Boolean(activeEntry) &&
    activeEntry!.periods.every((_, idx) => getStatus(idx) === "present") &&
    Object.keys(activeDraft.statuses).length > 0;

  const allAbsentStaged =
    !activeDraft.isHoliday &&
    Boolean(activeEntry) &&
    activeEntry!.periods.every((_, idx) => getStatus(idx) === "absent") &&
    Object.keys(activeDraft.statuses).length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: "var(--bg-backdrop)" }}
    >
      <div
        className="w-full sm:max-w-[460px] max-h-[90dvh] flex flex-col overflow-hidden"
        style={{
          backgroundColor: "var(--bg-card)",
          border: "1px solid var(--border-hairline)",
          borderRadius: "var(--radius-tile)",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 shrink-0"
          style={{ borderBottom: "1px solid var(--divider-inset)" }}
        >
          <div>
            <h2
              className="font-bold"
              style={{ fontSize: "var(--text-heading)", color: "var(--text-main)" }}
            >
              Catch-up queue
            </h2>
            <p
              className="text-[13px]"
              style={{ color: "var(--text-secondary)" }}
            >
              {queue === undefined
                ? "Loading unlogged days…"
                : queue.length === 0
                ? "No pending days"
                : `${queue.length} working ${
                    queue.length === 1 ? "day" : "days"
                  } waiting`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close catch-up modal"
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {queue === undefined ? (
            <div className="space-y-3 py-2" aria-label="Checking schedule">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="p-4 space-y-2.5"
                  style={{
                    borderRadius: "var(--radius-tile)",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  <div
                    className="h-4 w-1/2 rounded-full"
                    style={{ backgroundColor: "var(--bg-track)" }}
                  />
                  <div
                    className="h-10 w-full rounded-2xl"
                    style={{ backgroundColor: "var(--bg-track)" }}
                  />
                </div>
              ))}
            </div>
          ) : queue.length === 0 ? (
            <div className="py-10 flex flex-col items-center text-center space-y-3">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center"
                style={{
                  backgroundColor: "var(--bg-raised)",
                  color: "var(--color-success)",
                }}
              >
                <Sparkles size={22} strokeWidth={1.75} />
              </div>
              <div className="space-y-1">
                <h3
                  className="font-bold"
                  style={{ fontSize: "var(--text-heading)", color: "var(--text-main)" }}
                >
                  All caught up
                </h3>
                <p
                  className="text-[13px] max-w-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Every scheduled working day up to{" "}
                  {formatDateWithWeekday(todayDate)} is accounted for.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Queued date switcher pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {queue.map((entry) => {
                  const isActive = activeEntry?.date === entry.date;
                  return (
                    <button
                      key={entry.date}
                      type="button"
                      onClick={() => {
                        setSelectedDate(entry.date);
                        setError(null);
                      }}
                      className="shrink-0 px-3.5 rounded-full text-[13px] font-medium transition-colors"
                      style={{
                        minHeight: "36px",
                        backgroundColor: isActive
                          ? "var(--calendar-selected-bg)"
                          : "var(--bg-raised)",
                        color: isActive
                          ? "var(--calendar-selected-text)"
                          : "var(--text-secondary)",
                      }}
                    >
                      {formatDateWithWeekday(entry.date)}
                      {entry.date === todayDate ? " · Today" : ""}
                    </button>
                  );
                })}
              </div>

              {activeEntry && (
                <>
                  {/* Active date title */}
                  <div className="flex items-center justify-between text-[13px]">
                    <span style={{ color: "var(--text-secondary)" }}>
                      Logging{" "}
                      <strong style={{ color: "var(--text-main)" }}>
                        {formatDateWithWeekday(activeEntry.date)}
                      </strong>
                    </span>
                    <span
                      className="tabular-nums"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {activeEntry.periods.reduce((s, p) => s + p.hours, 0)}h
                      scheduled
                    </span>
                  </div>

                  {/* 3 Two-Click Whole-Day Shortcuts (stage draft only) */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      aria-pressed={allPresentStaged}
                      onClick={() => handleStageAll("present")}
                      className="flex items-center justify-center gap-1.5 px-2 rounded-2xl text-[13px] font-semibold transition-colors disabled:opacity-50"
                      style={{
                        minHeight: "44px",
                        backgroundColor: allPresentStaged
                          ? "var(--lime-present-tint)"
                          : "var(--bg-raised)",
                        color: allPresentStaged
                          ? "var(--lime-present-text)"
                          : "var(--text-main)",
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      <CheckCircle2 size={15} strokeWidth={1.75} />
                      <span>Attended all</span>
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      aria-pressed={allAbsentStaged}
                      onClick={() => handleStageAll("absent")}
                      className="flex items-center justify-center gap-1.5 px-2 rounded-2xl text-[13px] font-semibold transition-colors disabled:opacity-50"
                      style={{
                        minHeight: "44px",
                        backgroundColor: allAbsentStaged
                          ? "var(--color-danger-pill-bg)"
                          : "var(--bg-raised)",
                        color: allAbsentStaged
                          ? "var(--color-danger-pill-text)"
                          : "var(--text-main)",
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      <XCircle size={15} strokeWidth={1.75} />
                      <span>Absent all</span>
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      aria-pressed={activeDraft.isHoliday}
                      onClick={handleToggleStageHoliday}
                      className="flex items-center justify-center gap-1.5 px-2 rounded-2xl text-[13px] font-semibold transition-colors disabled:opacity-50"
                      style={{
                        minHeight: "44px",
                        backgroundColor: activeDraft.isHoliday
                          ? "var(--calendar-selected-bg)"
                          : "var(--bg-raised)",
                        color: activeDraft.isHoliday
                          ? "var(--calendar-selected-text)"
                          : "var(--text-main)",
                        border: activeDraft.isHoliday
                          ? "1px solid transparent"
                          : "1px solid var(--border-hairline)",
                      }}
                    >
                      <CalendarOff size={15} strokeWidth={1.75} />
                      <span>
                        {activeDraft.isHoliday ? "Holiday staged" : "Mark holiday"}
                      </span>
                    </button>
                  </div>

                  {/* Staged Holiday Banner or Period Toggles */}
                  {activeDraft.isHoliday ? (
                    <div
                      className="p-4 space-y-1.5"
                      style={{
                        borderRadius: "var(--radius-tile)",
                        backgroundColor: "var(--bg-raised)",
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      <div
                        className="flex items-center gap-2 text-[14px] font-semibold"
                        style={{ color: "var(--color-warning)" }}
                      >
                        <CalendarOff size={16} strokeWidth={1.75} />
                        <span>
                          Staged as Holiday for{" "}
                          {formatDateWithWeekday(activeEntry.date)}
                        </span>
                      </div>
                      <p
                        className="text-[13px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Tap “Save day &amp; next” below to confirm this holiday,
                        or tap “Holiday staged” / any period status to undo.
                      </p>
                    </div>
                  ) : null}

                  {/* Period-by-Period Custom Toggles */}
                  <div
                    className="space-y-2"
                    style={{ opacity: activeDraft.isHoliday ? 0.5 : 1 }}
                  >
                    {activeEntry.periods.map((p, idx) => {
                      const subject = resolveSubject(p.subjectId);
                      return (
                        <div
                          key={`${activeEntry.date}-${p.period}-${idx}`}
                          className="p-3.5 space-y-2.5"
                          style={{
                            borderRadius: "var(--radius-tile)",
                            backgroundColor: "var(--bg-raised)",
                            border: "1px solid var(--border-hairline)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p
                              className="text-[15px] font-medium truncate"
                              style={{ color: "var(--text-main)" }}
                            >
                              P{p.period} ·{" "}
                              {formatSubjectDisplayName(
                                subject?.name ?? p.subjectId
                              )}
                            </p>
                            <span
                              className="text-[13px] tabular-nums shrink-0"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {p.hours}h
                            </span>
                          </div>

                          <PeriodStatusPills
                            value={getStatus(idx)}
                            onChange={(status) => setStatus(idx, status)}
                            disabled={saving}
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {error && (
                <div
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-[13px]"
                  style={{
                    backgroundColor: "var(--color-danger-surface)",
                    border: "1px solid var(--color-danger-border)",
                    color: "var(--color-danger)",
                  }}
                >
                  <AlertTriangle size={16} strokeWidth={1.75} />
                  <span>{error}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className="shrink-0 px-5 pt-3 flex gap-2.5"
          style={{
            borderTop: "1px solid var(--divider-inset)",
            paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
          }}
        >
          {queue && queue.length === 0 ? (
            <button
              type="button"
              onClick={handleClose}
              className="flex-1 rounded-full text-[15px] font-bold"
              style={{
                minHeight: "48px",
                backgroundColor: "var(--accent-lime)",
                color: "var(--text-on-lime)",
              }}
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="px-5 rounded-full text-[15px] font-semibold"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--bg-raised)",
                  color: "var(--text-main)",
                }}
              >
                Later
              </button>
              <button
                type="button"
                disabled={saving || !activeEntry}
                onClick={handleSaveAndNext}
                className="flex-1 rounded-full text-[15px] font-bold disabled:opacity-40 flex items-center justify-center gap-1.5"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--accent-lime)",
                  color: "var(--text-on-lime)",
                }}
              >
                {saving ? (
                  <span>Saving…</span>
                ) : (
                  <>
                    <span>Save day &amp; next</span>
                    <ArrowRight size={16} strokeWidth={1.75} />
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
