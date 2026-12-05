/**
 * DutyLeaveView — Duty Leave Vault matching docs/ui-reference/duty-leave.png.
 */

import { useState, useMemo } from "react";
import {
  CheckCircle2,
  X,
  Plus,
  Minus,
  Trash2,
  Check,
  Filter,
} from "lucide-react";
import {
  useEffectiveSubjects,
  usePendingDLs,
  useDLRecords,
  useDailyLogs,
} from "@/hooks/useAttendanceStore";
import {
  createDLRecord,
  updateDLRecordStatus,
  deleteDLRecord,
} from "@/db/dlActions";
import { projectWithDL, overallOf } from "@/engine/attendance";
import type { DLRecordRow } from "@/db/database";
import type { DLStatus } from "@/engine/types2";
import type { PendingDL } from "@/engine/types";
import {
  formatPctTruncated,
  formatSubjectDisplayName,
} from "@/utils/attendanceFormat";
import { HeaderOverflowMenu } from "@/components/HeaderOverflowMenu";

interface DutyLeaveViewProps {
  todayDate: string;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatShortDayMonth(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const day = parseInt(dateStr.slice(8, 10), 10);
  const monthIdx = parseInt(dateStr.slice(5, 7), 10) - 1;
  return `${day} ${MONTH_SHORT[monthIdx] ?? dateStr.slice(5, 7)}`;
}

const STAGE_INDEX: Record<DLStatus, number> = {
  logged: 1,
  certificate_received: 2,
  applied: 3,
  applied_not_reflected: 3,
  reflected: 4,
};

const LIFECYCLE_OPTIONS: Array<{ status: DLStatus; label: string }> = [
  { status: "logged", label: "Logged" },
  { status: "certificate_received", label: "Cert received" },
  { status: "applied", label: "Applied" },
  { status: "reflected", label: "Reflected" },
];

export function DutyLeaveView({ todayDate }: DutyLeaveViewProps) {
  const subjects = useEffectiveSubjects();
  const pendingDLs = usePendingDLs();
  const allDLRecords = useDLRecords();
  const dailyLogs = useDailyLogs();

  const [pendingOnlyFilter, setPendingOnlyFilter] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<DLRecordRow | null>(null);

  // Add Claim Form state
  const [eventName, setEventName] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [hours, setHours] = useState(1);
  const [selectedDate, setSelectedDate] = useState(todayDate);
  const [status, setStatus] = useState<DLStatus>("logged");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { subjectById, subjectByCode } = useMemo(() => {
    const byId = new Map<string, NonNullable<typeof subjects>[number]>();
    const byCode = new Map<string, NonNullable<typeof subjects>[number]>();
    for (const s of subjects ?? []) {
      byId.set(s.id, s);
      byCode.set(s.code.toUpperCase(), s);
    }
    return { subjectById: byId, subjectByCode: byCode };
  }, [subjects]);

  function resolveSubject(rawId: string) {
    return subjectById.get(rawId) ?? subjectByCode.get(rawId.toUpperCase());
  }

  const loggedDLDates = useMemo(() => {
    if (!dailyLogs) return [];
    const dates = new Set<string>();
    for (const log of dailyLogs) {
      if (log.status === "dl" && !log.retired) {
        dates.add(log.date);
      }
    }
    return Array.from(dates).sort().reverse();
  }, [dailyLogs]);

  const { totalPendingHours, dlProjection } = useMemo(() => {
    if (!subjects || !pendingDLs || pendingDLs.length === 0) {
      return { totalPendingHours: 0, dlProjection: null };
    }

    const bySubject = new Map<string, number>();
    for (const dl of pendingDLs) {
      bySubject.set(dl.subjectId, (bySubject.get(dl.subjectId) ?? 0) + dl.hours);
    }

    const sanitized: PendingDL[] = [];
    for (const s of subjects) {
      const hrs = bySubject.get(s.id) ?? 0;
      const clamped = Math.min(hrs, Math.max(0, s.total - s.attended));
      if (clamped > 0) {
        sanitized.push({ subjectId: s.id, hours: clamped });
      }
    }

    const totalHrs = sanitized.reduce((sum, d) => sum + d.hours, 0);
    if (totalHrs === 0) {
      return { totalPendingHours: 0, dlProjection: null };
    }

    try {
      return {
        totalPendingHours: totalHrs,
        dlProjection: projectWithDL(subjects, sanitized),
      };
    } catch {
      return { totalPendingHours: totalHrs, dlProjection: null };
    }
  }, [subjects, pendingDLs]);

  async function handleCreateDL(e: React.FormEvent) {
    e.preventDefault();
    if (!eventName.trim()) {
      setFormError("Enter an event or activity name.");
      return;
    }
    const targetSubjectId = subjectId || subjects?.[0]?.id;
    if (!targetSubjectId) {
      setFormError("Select a subject.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await createDLRecord({
        eventName: eventName.trim(),
        subjectId: targetSubjectId,
        hours,
        logDates: [selectedDate],
        status,
      });
      setEventName("");
      setHours(1);
      setStatus("logged");
      setAddModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not save duty leave claim."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(id: string, nextStatus: DLStatus) {
    await updateDLRecordStatus(id, nextStatus);
    setEditingRecord((prev) =>
      prev && prev.id === id ? { ...prev, status: nextStatus } : prev
    );
  }

  async function handleDelete(id: string) {
    await deleteDLRecord(id);
    setEditingRecord(null);
  }

  if (!subjects) {
    return (
      <div className="space-y-4 pt-1">
        <div
          className="h-9 w-36 rounded-xl animate-pulse"
          style={{ backgroundColor: "var(--bg-card)" }}
        />
        <div
          className="h-40 animate-pulse"
          style={{
            backgroundColor: "var(--bg-card)",
            borderRadius: "var(--radius-hero)",
          }}
        />
      </div>
    );
  }

  const actualOverall = overallOf(subjects);
  const actualPct = formatPctTruncated(
    actualOverall.attended,
    actualOverall.total
  );
  const projectedPct = dlProjection
    ? dlProjection.projected.percentage
    : actualPct;

  const visibleClaims = (allDLRecords ?? []).filter((r) =>
    pendingOnlyFilter ? r.status !== "reflected" : true
  );

  return (
    <div className="space-y-6 pb-20">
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
          Duty leave
        </h1>

        <HeaderOverflowMenu
          items={[
            {
              label: pendingOnlyFilter ? "Show all claims" : "Pending only",
              Icon: Filter,
              onClick: () => setPendingOnlyFilter((v) => !v),
            },
            {
              label: "Add duty leave",
              Icon: Plus,
              onClick: () => setAddModalOpen(true),
            },
          ]}
        />
      </header>

      {/* Single Lime "If approved" Answer Card */}
      <section
        className="p-6 space-y-2.5"
        style={{
          backgroundColor: "var(--accent-lime)",
          color: "var(--text-on-lime)",
          borderRadius: "var(--radius-hero)",
        }}
      >
        <p className="text-[16px] font-medium">If approved</p>

        <div className="flex items-baseline tabular-nums">
          <span
            className="font-extrabold tracking-tight"
            style={{
              fontSize: "clamp(52px, 14vw, 64px)",
              lineHeight: 0.95,
              letterSpacing: "-0.03em",
            }}
          >
            {projectedPct}
          </span>
          <span
            className="font-extrabold ml-0.5"
            style={{ fontSize: "clamp(26px, 7vw, 34px)", lineHeight: 1 }}
          >
            %
          </span>
        </div>

        <p className="text-[14px] font-medium leading-snug">
          {totalPendingHours > 0
            ? `Up from ${actualPct}% · +${totalPendingHours}h pending`
            : `No pending hours · ${actualPct}% overall`}
        </p>
      </section>

      {/* Tracked claims */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            className="font-bold tracking-tight"
            style={{
              fontSize: "var(--text-heading)",
              color: "var(--text-main)",
            }}
          >
            Tracked claims
          </h2>
          {pendingOnlyFilter && (
            <button
              type="button"
              onClick={() => setPendingOnlyFilter(false)}
              className="text-[13px] font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              Showing pending
            </button>
          )}
        </div>

        {allDLRecords === undefined ? (
          <div
            className="h-24 animate-pulse"
            style={{
              backgroundColor: "var(--bg-card)",
              borderRadius: "var(--radius-tile)",
            }}
          />
        ) : visibleClaims.length === 0 ? (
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
              No duty leave claims tracked yet.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {visibleClaims.map((record) => {
              const subj = resolveSubject(record.subjectId);
              const subjLabel = formatSubjectDisplayName(
                subj?.name ?? record.subjectId
              );
              const dateLabel =
                record.logDates.length > 0
                  ? record.logDates.map(formatShortDayMonth).join(", ")
                  : "";
              const filledStages = STAGE_INDEX[record.status];

              return (
                <li key={record.id}>
                  <button
                    type="button"
                    onClick={() => setEditingRecord(record)}
                    className="w-full text-left p-4 space-y-3 transition-opacity active:opacity-85"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      border: "1px solid var(--border-hairline)",
                      borderRadius: "var(--radius-tile)",
                    }}
                  >
                    {/* Two-column header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className="font-medium truncate"
                          style={{
                            fontSize: "var(--text-row)",
                            color: "var(--text-main)",
                          }}
                        >
                          {record.eventName}
                        </p>
                        <p
                          className="truncate"
                          style={{
                            fontSize: "var(--text-secondary-size)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {subjLabel}
                          {dateLabel ? ` · ${dateLabel}` : ""}
                        </p>
                      </div>

                      <span
                        className="font-semibold tabular-nums whitespace-nowrap shrink-0"
                        style={{
                          fontSize: "var(--text-key)",
                          color: "var(--text-main)",
                        }}
                      >
                        +{record.hours}h
                      </span>
                    </div>

                    {/* Thin 4-segment progress line */}
                    <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className="h-1 rounded-full"
                          style={{
                            backgroundColor:
                              step <= filledStages
                                ? "var(--text-main)"
                                : "var(--bg-track)",
                          }}
                        />
                      ))}
                    </div>

                    {/* Single active stage label */}
                    {record.status === "reflected" ? (
                      <div
                        className="flex items-center gap-1.5"
                        style={{
                          fontSize: "var(--text-secondary-size)",
                          color: "var(--color-success)",
                        }}
                      >
                        <CheckCircle2 size={14} strokeWidth={1.75} />
                        <span>Reflected in ETLAB</span>
                      </div>
                    ) : record.status === "applied" ||
                      record.status === "applied_not_reflected" ? (
                      <div
                        className="flex items-center gap-2"
                        style={{
                          fontSize: "var(--text-secondary-size)",
                          color: "var(--color-warning)",
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: "var(--color-warning)" }}
                        />
                        <span>
                          {record.status === "applied_not_reflected"
                            ? "Applied · not yet reflected in ETLAB"
                            : "Applied · waiting for ETLAB"}
                        </span>
                      </div>
                    ) : record.status === "certificate_received" ? (
                      <p
                        style={{
                          fontSize: "var(--text-secondary-size)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        Cert · certificate received
                      </p>
                    ) : (
                      <p
                        style={{
                          fontSize: "var(--text-secondary-size)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        Logged · waiting for certificate
                      </p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Pinned Lime Primary Button cleanly above the Floating Tab Bar */}
      <div
        className="fixed inset-x-0 z-20 px-4 pointer-events-none"
        style={{ bottom: "calc(92px + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="max-w-[468px] mx-auto">
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="pointer-events-auto w-full rounded-full text-[16px] font-bold transition-opacity active:opacity-85"
            style={{
              minHeight: "54px",
              backgroundColor: "var(--accent-lime)",
              color: "var(--text-on-lime)",
            }}
          >
            Add duty leave
          </button>
        </div>
      </div>

      {/* ====================================================================
          CLAIM STATUS / DELETE ACTION SHEET
      ==================================================================== */}
      {editingRecord && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setEditingRecord(null)}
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
              <div className="min-w-0">
                <p
                  className="text-[13px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {formatSubjectDisplayName(
                    resolveSubject(editingRecord.subjectId)?.name ??
                      editingRecord.subjectId
                  )}{" "}
                  · +{editingRecord.hours}h
                </p>
                <h3
                  className="font-bold truncate"
                  style={{
                    fontSize: "var(--text-heading)",
                    color: "var(--text-main)",
                  }}
                >
                  {editingRecord.eventName}
                </h3>
              </div>

              <button
                type="button"
                aria-label="Close claim actions"
                onClick={() => setEditingRecord(null)}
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

            <div className="space-y-2">
              {LIFECYCLE_OPTIONS.map((opt) => {
                const isSelected = editingRecord.status === opt.status;
                return (
                  <button
                    key={opt.status}
                    type="button"
                    onClick={() =>
                      handleStatusChange(editingRecord.id, opt.status)
                    }
                    className="w-full flex items-center justify-between px-4 rounded-2xl text-[15px] font-medium"
                    style={{
                      minHeight: "48px",
                      backgroundColor: isSelected
                        ? "var(--bg-raised)"
                        : "transparent",
                      border: "1px solid var(--border-hairline)",
                      color: "var(--text-main)",
                    }}
                  >
                    <span>{opt.label}</span>
                    {isSelected && <Check size={17} strokeWidth={1.75} />}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleDelete(editingRecord.id)}
              className="w-full flex items-center justify-center gap-2 rounded-full text-[15px] font-semibold"
              style={{
                minHeight: "48px",
                backgroundColor: "var(--color-danger-surface)",
                border: "1px solid var(--color-danger-border)",
                color: "var(--color-danger)",
              }}
            >
              <Trash2 size={16} strokeWidth={1.75} />
              Delete claim
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          ADD DUTY LEAVE MODAL
      ==================================================================== */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="w-full max-w-[440px] max-h-[88dvh] overflow-y-auto p-6 space-y-4"
            style={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-hero)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3
                className="font-bold"
                style={{ fontSize: "var(--text-heading)" }}
              >
                Add duty leave
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setAddModalOpen(false)}
                className="flex items-center justify-center rounded-full"
                style={{
                  width: "44px",
                  height: "44px",
                  backgroundColor: "var(--bg-raised)",
                }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleCreateDL} className="space-y-4">
              {formError && (
                <p
                  className="text-[13px] font-medium px-3 py-2 rounded-xl"
                  style={{
                    backgroundColor: "var(--color-danger-surface)",
                    color: "var(--color-danger)",
                  }}
                >
                  {formError}
                </p>
              )}

              <div className="space-y-1.5">
                <label
                  className="block text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Event name
                </label>
                <input
                  type="text"
                  placeholder="e.g. IEEE RAS Workshop"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  className="w-full rounded-2xl px-4 text-[15px] focus:outline-none"
                  style={{
                    minHeight: "48px",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                    color: "var(--text-main)",
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  className="block text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Subject
                </label>
                <select
                  value={subjectId || subjects[0]?.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSubjectId(nextId);
                    const s = resolveSubject(nextId);
                    if (s) setHours(Math.max(1, s.hoursPerSession));
                  }}
                  className="w-full rounded-2xl px-4 text-[15px] focus:outline-none"
                  style={{
                    minHeight: "48px",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                    color: "var(--text-main)",
                  }}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatSubjectDisplayName(s.name)} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    className="block text-[13px] font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Hours
                  </label>
                  <div
                    className="flex items-center justify-between px-2 rounded-2xl"
                    style={{
                      minHeight: "48px",
                      backgroundColor: "var(--bg-raised)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setHours((h) => Math.max(1, h - 1))}
                      className="flex items-center justify-center rounded-full"
                      style={{ width: "36px", height: "36px" }}
                    >
                      <Minus size={15} strokeWidth={1.75} />
                    </button>
                    <span className="text-[16px] font-semibold tabular-nums">
                      {hours}h
                    </span>
                    <button
                      type="button"
                      onClick={() => setHours((h) => Math.min(6, h + 1))}
                      className="flex items-center justify-center rounded-full"
                      style={{ width: "36px", height: "36px" }}
                    >
                      <Plus size={15} strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    className="block text-[13px] font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Date
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full rounded-2xl px-3 text-[14px] focus:outline-none"
                    style={{
                      minHeight: "48px",
                      backgroundColor: "var(--bg-raised)",
                      border: "1px solid var(--border-hairline)",
                      color: "var(--text-main)",
                    }}
                  />
                </div>
              </div>

              {loggedDLDates.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className="text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    From DL logs:
                  </span>
                  {loggedDLDates.slice(0, 3).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelectedDate(d)}
                      className="px-3 py-1 rounded-full text-[13px] font-medium"
                      style={{
                        backgroundColor:
                          selectedDate === d
                            ? "var(--text-main)"
                            : "var(--bg-raised)",
                        color:
                          selectedDate === d
                            ? "var(--bg-canvas)"
                            : "var(--text-secondary)",
                      }}
                    >
                      {formatShortDayMonth(d)}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  className="block text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Initial stage
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { status: "logged", label: "Logged" },
                      { status: "certificate_received", label: "Cert" },
                      { status: "applied", label: "Applied" },
                    ] as const
                  ).map((opt) => {
                    const active = status === opt.status;
                    return (
                      <button
                        key={opt.status}
                        type="button"
                        onClick={() => setStatus(opt.status)}
                        className="rounded-full text-[13px] font-semibold"
                        style={{
                          minHeight: "40px",
                          backgroundColor: active
                            ? "var(--text-main)"
                            : "var(--bg-raised)",
                          color: active
                            ? "var(--bg-canvas)"
                            : "var(--text-secondary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full text-[16px] font-bold"
                style={{
                  minHeight: "52px",
                  backgroundColor: "var(--accent-lime)",
                  color: "var(--text-on-lime)",
                }}
              >
                {submitting ? "Saving…" : "Save claim"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
