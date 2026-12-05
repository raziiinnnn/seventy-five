/**
 * ScheduleView — Daily Log & Timetable Editor matching docs/ui-reference/schedule.png.
 */

import { useState, useMemo, useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CalendarOff,
  Copy,
  RotateCcw,
  Trash2,
  Plus,
  ArrowUp,
  ArrowDown,
  X,
  Check,
  Clock,
} from "lucide-react";
import {
  addDaysToDate,
  getWeekdayKey,
  isDefaultWorkingDay,
  getScheduledPeriodsForDate,
} from "@/engine/calendar";
import type {
  CalendarOverride,
  PeriodEvent,
  ScheduledPeriod,
  Weekday,
} from "@/engine/types2";
import {
  useSubjects,
  useEffectiveSubjects,
  useTimetableRows,
  timetableRowsToEngineFormat,
  useCalendarOverrides,
  useLogsForDate,
  useAppCatchUpQueue,
} from "@/hooks/useAttendanceStore";
import {
  saveDayAttendanceLogs,
  clearDayAttendanceLogs,
  setDateOverride,
  saveWeekdayTimetable,
} from "@/db/logActions";
import {
  formatDateWithWeekday,
  formatPctTruncated,
  formatSubjectDisplayName,
  WEEKDAY_SHORT_LABELS,
} from "@/utils/attendanceFormat";
import { HeaderOverflowMenu, type OverflowMenuItem } from "@/components/HeaderOverflowMenu";

interface ScheduleViewProps {
  todayDate: string;
  onOpenCatchUp?: () => void;
}

const CLONE_WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri"];
const ALL_WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat"];
const HOUR_OPTIONS = [1, 2, 3, 4] as const;

const STATUS_META: Record<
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
    bg: "var(--bg-raised)",
    color: "var(--text-main)",
  },
  cancelled: {
    label: "Off",
    bg: "var(--bg-raised)",
    color: "var(--text-secondary)",
  },
};

const STATUS_PICKER_OPTIONS: Array<{
  value: PeriodEvent;
  label: string;
  desc: string;
}> = [
  { value: "present", label: "Present", desc: "Counts toward attended & total" },
  { value: "absent", label: "Absent", desc: "Counts toward total only" },
  { value: "dl", label: "DL", desc: "Duty leave — pending approval" },
  { value: "cancelled", label: "Off", desc: "Class cancelled — excluded" },
];

export function ScheduleView({ todayDate, onOpenCatchUp }: ScheduleViewProps) {
  const subjects = useSubjects();
  const effectiveSubjects = useEffectiveSubjects();
  const timetableRows = useTimetableRows();
  const timetable = useMemo(
    () => (timetableRows ? timetableRowsToEngineFormat(timetableRows) : undefined),
    [timetableRows]
  );
  const overrides = useCalendarOverrides();
  const catchUpQueue = useAppCatchUpQueue(todayDate);

  const [subTab, setSubTab] = useState<"daily" | "timetable">("daily");
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const existingLogs = useLogsForDate(selectedDate);

  // Daily log state
  const [draftStatuses, setDraftStatuses] = useState<Record<number, PeriodEvent>>({});
  const [statusPickerIdx, setStatusPickerIdx] = useState<number | null>(null);
  const [dailySaving, setDailySaving] = useState(false);
  const [dailySavedFeedback, setDailySavedFeedback] = useState(false);
  const lastDailySyncKeyRef = useRef<string>("");
  const lastDailyDateRef = useRef<string>(todayDate);

  // Override sheets
  const [holidaySheetOpen, setHolidaySheetOpen] = useState(false);
  const [holidayReason, setHolidayReason] = useState("Holiday");
  const [cloneSheetOpen, setCloneSheetOpen] = useState(false);

  // Timetable editor state
  const [selectedWeekday, setSelectedWeekday] = useState<Weekday>(() => {
    const k = getWeekdayKey(todayDate);
    return k === "sun" ? "mon" : k;
  });
  const [draftPeriods, setDraftPeriods] = useState<ScheduledPeriod[]>([]);
  const [ttDirty, setTtDirty] = useState(false);
  const [ttSaving, setTtSaving] = useState(false);
  const [ttSavedFeedback, setTtSavedFeedback] = useState(false);
  const lastTtSyncKeyRef = useRef<string>("");
  const lastTtWeekdayRef = useRef<Weekday>(selectedWeekday);

  // Subject lookup maps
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

  const scheduledPeriods = useMemo<ScheduledPeriod[]>(() => {
    if (!timetable || !overrides) return [];
    return getScheduledPeriodsForDate(selectedDate, timetable, overrides);
  }, [selectedDate, timetable, overrides]);

  // Sync draft statuses ONLY when date, scheduled periods, or persisted logs actually change
  const dailySyncKey = useMemo(() => {
    if (!existingLogs) return "";
    const periodsSig = scheduledPeriods
      .map((p) => `${p.period}:${p.subjectId}:${p.hours}`)
      .join(",");
    const logsSig = existingLogs
      .map((l) => `${l.period}:${l.subjectId}:${l.status}:${l.hours}`)
      .join(",");
    return `${selectedDate}|${periodsSig}|${logsSig}`;
  }, [selectedDate, existingLogs, scheduledPeriods]);

  useEffect(() => {
    if (!existingLogs || !dailySyncKey) return;
    if (lastDailySyncKeyRef.current === dailySyncKey) return;
    lastDailySyncKeyRef.current = dailySyncKey;

    const next: Record<number, PeriodEvent> = {};
    const usedLogIndices = new Set<number>();

    scheduledPeriods.forEach((p, idx) => {
      const resolvedId = resolveSubject(p.subjectId)?.id ?? p.subjectId;
      const matchIdx = existingLogs.findIndex(
        (l, li) =>
          !usedLogIndices.has(li) &&
          l.period === p.period &&
          (l.subjectId === resolvedId || l.subjectId === p.subjectId)
      );
      if (matchIdx >= 0) {
        usedLogIndices.add(matchIdx);
        next[idx] = existingLogs[matchIdx]!.status;
      } else {
        const periodIdx = existingLogs.findIndex(
          (l, li) => !usedLogIndices.has(li) && l.period === p.period
        );
        if (periodIdx >= 0) {
          usedLogIndices.add(periodIdx);
          next[idx] = existingLogs[periodIdx]!.status;
        } else {
          next[idx] = "present";
        }
      }
    });

    setDraftStatuses(next);
    if (lastDailyDateRef.current !== selectedDate) {
      lastDailyDateRef.current = selectedDate;
      setDailySavedFeedback(false);
    }
  }, [dailySyncKey, existingLogs, scheduledPeriods, selectedDate]);

  const activeOverride: CalendarOverride | undefined = overrides?.[selectedDate];

  useEffect(() => {
    if (activeOverride?.kind === "holiday" && activeOverride.reason) {
      setHolidayReason(activeOverride.reason);
    } else {
      setHolidayReason("Holiday");
    }
  }, [selectedDate, activeOverride]);

  // Sync timetable draft ONLY when weekday changes or DB timetable for that weekday changes
  const timetableSyncKey = useMemo(() => {
    if (!timetable) return "";
    const rows = timetable[selectedWeekday] ?? [];
    const sig = rows.map((p) => `${p.period}:${p.subjectId}:${p.hours}`).join(",");
    return `${selectedWeekday}|${sig}`;
  }, [selectedWeekday, timetable]);

  useEffect(() => {
    if (!timetable || !timetableSyncKey) return;
    if (lastTtSyncKeyRef.current === timetableSyncKey) return;
    lastTtSyncKeyRef.current = timetableSyncKey;

    const rows = timetable[selectedWeekday] ?? [];
    setDraftPeriods(rows.map((p) => ({ ...p })));
    setTtDirty(false);
    if (lastTtWeekdayRef.current !== selectedWeekday) {
      lastTtWeekdayRef.current = selectedWeekday;
      setTtSavedFeedback(false);
    }
  }, [timetableSyncKey, selectedWeekday, timetable]);

  // Compute live "Effect of this day" preview without modifying stored state
  const dayEffect = useMemo(() => {
    if (!effectiveSubjects || !existingLogs) {
      return {
        beforePct: "0.0",
        afterPct: "0.0",
        summary: "Loading schedule…",
        changed: false,
      };
    }

    let baseAttended = 0;
    let baseTotal = 0;
    const effectiveById = new Map(effectiveSubjects.map((s) => [s.id, s]));

    for (const s of effectiveSubjects) {
      baseAttended += s.attended;
      baseTotal += s.total;
    }

    // Remove existing saved logs on selectedDate that sit above anchor so baseline is clean
    for (const log of existingLogs) {
      const subj = effectiveById.get(log.subjectId);
      if (!subj || selectedDate <= subj.asOfDate) continue;
      if (log.status === "present") {
        baseAttended -= log.hours;
        baseTotal -= log.hours;
      } else if (log.status === "absent" || log.status === "dl") {
        baseTotal -= log.hours;
      }
    }

    let addAttended = 0;
    let addTotal = 0;
    let presentHours = 0;
    let absentHours = 0;
    let dlHours = 0;
    let offHours = 0;
    let anyCountsOverAnchor = false;

    scheduledPeriods.forEach((p, idx) => {
      const status = draftStatuses[idx] ?? "present";
      if (status === "present") presentHours += p.hours;
      else if (status === "absent") absentHours += p.hours;
      else if (status === "dl") dlHours += p.hours;
      else offHours += p.hours;

      const resolved = resolveSubject(p.subjectId);
      const eff = resolved ? effectiveById.get(resolved.id) : undefined;
      if (!eff || selectedDate <= eff.asOfDate) return;

      anyCountsOverAnchor = true;
      if (status === "present") {
        addAttended += p.hours;
        addTotal += p.hours;
      } else if (status === "absent" || status === "dl") {
        addTotal += p.hours;
      }
    });

    const beforePct = formatPctTruncated(baseAttended, baseTotal);
    const afterPct = formatPctTruncated(
      baseAttended + addAttended,
      baseTotal + addTotal
    );

    let summary = "No classes scheduled";
    if (scheduledPeriods.length > 0) {
      if (!anyCountsOverAnchor) {
        summary = "On or before ETLAB anchor";
      } else if (absentHours > 0) {
        summary = `${absentHours} ${
          absentHours === 1 ? "hour" : "hours"
        } marked absent`;
      } else if (dlHours > 0) {
        summary = `${dlHours} ${
          dlHours === 1 ? "hour" : "hours"
        } marked duty leave`;
      } else if (offHours > 0 && presentHours === 0) {
        summary = "All classes marked off";
      } else {
        summary = `${presentHours} ${
          presentHours === 1 ? "hour" : "hours"
        } marked present`;
      }
    }

    return {
      beforePct,
      afterPct,
      summary,
      changed: scheduledPeriods.length > 0 && anyCountsOverAnchor,
    };
  }, [effectiveSubjects, existingLogs, scheduledPeriods, draftStatuses, selectedDate]);

  if (!subjects || !timetable || !overrides) {
    return (
      <div className="space-y-4 pt-1">
        <div
          className="h-9 w-36 rounded-xl animate-pulse"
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

  function getDayTypeLabel(): string {
    if (activeOverride) {
      if (activeOverride.kind === "holiday") {
        return activeOverride.reason || "Holiday";
      }
      if (activeOverride.kind === "follow_weekday") {
        return `Following ${WEEKDAY_SHORT_LABELS[activeOverride.weekday]}`;
      }
      return "Custom schedule";
    }
    const wd = getWeekdayKey(selectedDate);
    if (wd === "sun") return "Sunday · Holiday";
    if (wd === "sat") {
      return isDefaultWorkingDay(selectedDate)
        ? "Working Saturday"
        : "2nd & 4th Sat holiday";
    }
    return "Working day";
  }

  function handleMarkAllPresent() {
    const next: Record<number, PeriodEvent> = {};
    scheduledPeriods.forEach((_, idx) => {
      next[idx] = "present";
    });
    setDraftStatuses(next);
    setDailySavedFeedback(false);
  }

  async function handleSaveDayLog() {
    if (scheduledPeriods.length === 0 || dailySaving) return;
    setDailySaving(true);
    try {
      const entries = scheduledPeriods.map((p, idx) => {
        const resolved = resolveSubject(p.subjectId);
        return {
          period: p.period,
          subjectId: resolved?.id ?? p.subjectId,
          hours: p.hours,
          status: draftStatuses[idx] ?? "present",
        };
      });
      await saveDayAttendanceLogs(selectedDate, entries);
      setDailySavedFeedback(true);
      window.setTimeout(() => setDailySavedFeedback(false), 2000);
    } finally {
      setDailySaving(false);
    }
  }

  async function handleToggleHolidayConfirm() {
    setDailySaving(true);
    try {
      if (activeOverride?.kind === "holiday") {
        await setDateOverride(selectedDate, null);
      } else {
        await setDateOverride(selectedDate, {
          kind: "holiday",
          reason: holidayReason.trim() || "Holiday",
        });
      }
      setHolidaySheetOpen(false);
    } finally {
      setDailySaving(false);
    }
  }

  async function handleCloneWeekday(wd: Weekday) {
    setDailySaving(true);
    try {
      await setDateOverride(selectedDate, { kind: "follow_weekday", weekday: wd });
      setCloneSheetOpen(false);
    } finally {
      setDailySaving(false);
    }
  }

  async function handleResetOverride() {
    setDailySaving(true);
    try {
      await setDateOverride(selectedDate, null);
      setHolidaySheetOpen(false);
      setCloneSheetOpen(false);
    } finally {
      setDailySaving(false);
    }
  }

  async function handleClearDayLogs() {
    setDailySaving(true);
    try {
      await clearDayAttendanceLogs(selectedDate);
    } finally {
      setDailySaving(false);
    }
  }

  // Weekly timetable editing helpers
  function handleSubjectChange(idx: number, newSubjectId: string) {
    const subj = resolveSubject(newSubjectId);
    setDraftPeriods((prev) =>
      prev.map((p, i) =>
        i === idx
          ? {
              ...p,
              subjectId: newSubjectId,
              hours: subj ? Math.max(1, subj.hoursPerSession) : p.hours,
            }
          : p
      )
    );
    setTtDirty(true);
    setTtSavedFeedback(false);
  }

  function handleHoursChange(idx: number, hrs: number) {
    setDraftPeriods((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, hours: hrs } : p))
    );
    setTtDirty(true);
    setTtSavedFeedback(false);
  }

  function handleMovePeriod(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= draftPeriods.length) return;
    setDraftPeriods((prev) => {
      const next = prev.map((p) => ({ ...p }));
      const a = next[idx];
      const b = next[target];
      if (!a || !b) return prev;
      next[idx] = b;
      next[target] = a;
      return next.map((p, i) => ({ ...p, period: i + 1 }));
    });
    setTtDirty(true);
    setTtSavedFeedback(false);
  }

  function handleDeletePeriod(idx: number) {
    setDraftPeriods((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((p, i) => ({ ...p, period: i + 1 }))
    );
    setTtDirty(true);
    setTtSavedFeedback(false);
  }

  function handleAddPeriod() {
    const first = subjects?.[0];
    if (!first) return;
    setDraftPeriods((prev) => [
      ...prev,
      {
        period: prev.length + 1,
        subjectId: first.id,
        hours: Math.max(1, first.hoursPerSession),
      },
    ]);
    setTtDirty(true);
    setTtSavedFeedback(false);
  }

  async function handleSaveTimetable() {
    if (ttSaving) return;
    setTtSaving(true);
    try {
      await saveWeekdayTimetable(selectedWeekday, draftPeriods);
      setTtDirty(false);
      setTtSavedFeedback(true);
      window.setTimeout(() => setTtSavedFeedback(false), 2000);
    } finally {
      setTtSaving(false);
    }
  }

  const isLogged = (existingLogs?.length ?? 0) > 0;
  const overflowItems: OverflowMenuItem[] = [
    {
      label:
        activeOverride?.kind === "holiday" ? "Unmark holiday" : "Mark holiday",
      Icon: CalendarOff,
      onClick: () => setHolidaySheetOpen(true),
    },
    {
      label: "Clone weekday",
      Icon: Copy,
      onClick: () => setCloneSheetOpen(true),
    },
    ...(activeOverride
      ? [
          {
            label: "Reset override",
            Icon: RotateCcw,
            onClick: () => handleResetOverride(),
          },
        ]
      : []),
    ...(catchUpQueue && catchUpQueue.length > 0 && onOpenCatchUp
      ? [
          {
            label: `Catch-up queue (${catchUpQueue.length})`,
            Icon: Clock,
            onClick: onOpenCatchUp,
          },
        ]
      : []),
    ...(isLogged
      ? [
          {
            label: "Clear day log",
            Icon: Trash2,
            danger: true,
            onClick: () => handleClearDayLogs(),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 pb-6">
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
          Schedule
        </h1>

        <HeaderOverflowMenu items={overflowItems} />
      </header>

      {/* Pill Segmented Control (Daily log / Timetable) */}
      <div
        className="grid grid-cols-2 p-1 rounded-full"
        style={{
          backgroundColor: "var(--bg-raised)",
          border: "1px solid var(--border-hairline)",
        }}
      >
        {(
          [
            { id: "daily", label: "Daily log" },
            { id: "timetable", label: "Timetable" },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className="rounded-full text-[14px] font-semibold transition-colors"
              style={{
                minHeight: "40px",
                backgroundColor: active ? "var(--bg-card)" : "transparent",
                color: active ? "var(--text-main)" : "var(--text-secondary)",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          DAILY LOG
      ==================================================================== */}
      {subTab === "daily" && (
        <div className="space-y-6">
          {/* Date Selector */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              aria-label="Previous day"
              onClick={() => setSelectedDate(addDaysToDate(selectedDate, -1))}
              className="flex items-center justify-center rounded-2xl transition-opacity active:opacity-75"
              style={{
                width: "44px",
                height: "44px",
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-hairline)",
                color: "var(--text-main)",
              }}
            >
              <ChevronLeft size={18} strokeWidth={1.75} />
            </button>

            <div className="relative flex flex-col items-center justify-center text-center min-w-0 px-3 py-1">
              <span
                className="font-semibold tabular-nums"
                style={{
                  fontSize: "var(--text-key)",
                  color: "var(--text-main)",
                }}
              >
                {formatDateWithWeekday(selectedDate)}
              </span>
              <span
                className="leading-snug"
                style={{
                  fontSize: "var(--text-secondary-size)",
                  color: "var(--text-secondary)",
                }}
              >
                {getDayTypeLabel()}
              </span>
              <input
                type="date"
                aria-label="Pick date"
                value={selectedDate}
                onChange={(e) => {
                  if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                    setSelectedDate(e.target.value);
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            <button
              type="button"
              aria-label="Next day"
              onClick={() => setSelectedDate(addDaysToDate(selectedDate, 1))}
              className="flex items-center justify-center rounded-2xl transition-opacity active:opacity-75"
              style={{
                width: "44px",
                height: "44px",
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-hairline)",
                color: "var(--text-main)",
              }}
            >
              <ChevronRight size={18} strokeWidth={1.75} />
            </button>
          </div>

          {/* Slim Lime Answer Card: Effect of this day */}
          <section
            className="px-5 py-4 flex items-center justify-between gap-3"
            style={{
              backgroundColor: "var(--accent-lime)",
              color: "var(--text-on-lime)",
              borderRadius: "var(--radius-tile)",
            }}
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-[16px] font-semibold leading-snug">
                Effect of this day
              </p>
              <p className="text-[13px] font-medium leading-snug truncate">
                {dayEffect.summary}
              </p>
            </div>

            <div className="font-bold tabular-nums whitespace-nowrap shrink-0 text-[18px]">
              {dayEffect.changed
                ? `${dayEffect.beforePct}% → ${dayEffect.afterPct}%`
                : `${dayEffect.beforePct}%`}
            </div>
          </section>

          {/* Classes Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2
                className="font-bold tracking-tight"
                style={{
                  fontSize: "var(--text-heading)",
                  color: "var(--text-main)",
                }}
              >
                {selectedDate === todayDate
                  ? "Today’s classes"
                  : "Scheduled classes"}
              </h2>

              {scheduledPeriods.length > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllPresent}
                  className="px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-opacity active:opacity-80"
                  style={{
                    minHeight: "36px",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                    color: "var(--text-main)",
                  }}
                >
                  Mark all present
                </button>
              )}
            </div>

            {scheduledPeriods.length === 0 ? (
              <div
                className="p-6 text-center space-y-3"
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
                  No classes scheduled for this day.
                </p>
                <button
                  type="button"
                  onClick={() => setCloneSheetOpen(true)}
                  className="px-4 rounded-full text-[13px] font-semibold"
                  style={{
                    minHeight: "40px",
                    backgroundColor: "var(--bg-raised)",
                    color: "var(--text-main)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  Clone weekday timetable
                </button>
              </div>
            ) : (
              <ul className="space-y-2">
                {scheduledPeriods.map((p, idx) => {
                  const subj = resolveSubject(p.subjectId);
                  const status = draftStatuses[idx] ?? "present";
                  const meta = STATUS_META[status];
                  const isAbsent = status === "absent";
                  const periodPrefix =
                    p.hours > 1
                      ? `P${p.period}–P${p.period + p.hours - 1}`
                      : `P${p.period}`;

                  return (
                    <li
                      key={`${selectedDate}-${p.period}-${idx}`}
                      className="flex items-center justify-between gap-3 p-4"
                      style={{
                        minHeight: "72px",
                        borderRadius: "var(--radius-tile)",
                        backgroundColor: isAbsent
                          ? "var(--color-danger-surface)"
                          : "var(--bg-card)",
                        border: isAbsent
                          ? "1px solid var(--color-danger-border)"
                          : "none",
                      }}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className="font-medium leading-snug truncate"
                          style={{
                            fontSize: "var(--text-row)",
                            color: "var(--text-main)",
                          }}
                        >
                          {periodPrefix} ·{" "}
                          {formatSubjectDisplayName(
                            subj?.name ?? p.subjectId
                          )}
                        </p>
                        <p
                          className="tabular-nums"
                          style={{
                            fontSize: "var(--text-secondary-size)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {p.hours}h
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setStatusPickerIdx(idx)}
                        className="inline-flex items-center justify-center gap-1 px-4 rounded-full text-[14px] font-semibold whitespace-nowrap shrink-0 transition-opacity active:opacity-80"
                        style={{
                          minHeight: "44px",
                          minWidth: "96px",
                          backgroundColor: meta.bg,
                          color: meta.color,
                        }}
                      >
                        <span>{meta.label}</span>
                        <ChevronDown size={15} strokeWidth={1.75} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Primary Button: Save day log */}
          {scheduledPeriods.length > 0 && (
            <button
              type="button"
              disabled={dailySaving}
              onClick={handleSaveDayLog}
              className="w-full rounded-full text-[16px] font-bold transition-opacity active:opacity-85 disabled:opacity-50"
              style={{
                minHeight: "54px",
                backgroundColor: "var(--accent-lime)",
                color: "var(--text-on-lime)",
              }}
            >
              {dailySaving
                ? "Saving…"
                : dailySavedFeedback
                ? "Day log saved"
                : "Save day log"}
            </button>
          )}
        </div>
      )}

      {/* ====================================================================
          WEEKLY TIMETABLE EDITOR
      ==================================================================== */}
      {subTab === "timetable" && (
        <div className="space-y-6">
          {/* Mon-Sat pill switcher */}
          <div className="grid grid-cols-6 gap-1.5">
            {ALL_WEEKDAYS.map((wd) => {
              const active = selectedWeekday === wd;
              const hrs = (timetable[wd] ?? []).reduce(
                (s, p) => s + p.hours,
                0
              );
              return (
                <button
                  key={wd}
                  type="button"
                  onClick={() => setSelectedWeekday(wd)}
                  className="flex flex-col items-center justify-center py-2 rounded-2xl transition-colors"
                  style={{
                    minHeight: "52px",
                    backgroundColor: active
                      ? "var(--text-main)"
                      : "var(--bg-card)",
                    color: active ? "var(--bg-canvas)" : "var(--text-main)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  <span className="text-[13px] font-semibold">
                    {WEEKDAY_SHORT_LABELS[wd]}
                  </span>
                  <span
                    className="text-[11px] tabular-nums"
                    style={{
                      color: active
                        ? "var(--bg-canvas)"
                        : "var(--text-secondary)",
                      opacity: active ? 0.8 : 1,
                    }}
                  >
                    {hrs}h
                  </span>
                </button>
              );
            })}
          </div>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2
                className="font-bold tracking-tight"
                style={{
                  fontSize: "var(--text-heading)",
                  color: "var(--text-main)",
                }}
              >
                {WEEKDAY_SHORT_LABELS[selectedWeekday]} classes
              </h2>
              <span
                className="text-[13px] tabular-nums"
                style={{ color: "var(--text-secondary)" }}
              >
                {draftPeriods.reduce((s, p) => s + p.hours, 0)}h total
                {ttDirty ? " · Unsaved" : ""}
              </span>
            </div>

            {draftPeriods.length === 0 ? (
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
                  No periods configured for{" "}
                  {WEEKDAY_SHORT_LABELS[selectedWeekday]}.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {draftPeriods.map((p, idx) => (
                  <li
                    key={`${selectedWeekday}-${idx}`}
                    className="p-4 space-y-2.5"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      border: "1px solid var(--border-hairline)",
                      borderRadius: "var(--radius-tile)",
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[14px] font-semibold tabular-nums w-7 shrink-0"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        P{idx + 1}
                      </span>

                      <select
                        aria-label={`Period ${idx + 1} subject`}
                        value={resolveSubject(p.subjectId)?.id ?? p.subjectId}
                        onChange={(e) =>
                          handleSubjectChange(idx, e.target.value)
                        }
                        className="flex-1 min-w-0 rounded-xl px-3 text-[14px] font-medium focus:outline-none"
                        style={{
                          minHeight: "44px",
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

                      <select
                        aria-label={`Period ${idx + 1} hours`}
                        value={p.hours}
                        onChange={(e) =>
                          handleHoursChange(
                            idx,
                            parseInt(e.target.value, 10) || 1
                          )
                        }
                        className="w-16 rounded-xl px-2 text-[14px] font-semibold tabular-nums focus:outline-none"
                        style={{
                          minHeight: "44px",
                          backgroundColor: "var(--bg-raised)",
                          border: "1px solid var(--border-hairline)",
                          color: "var(--text-main)",
                        }}
                      >
                        {HOUR_OPTIONS.map((h) => (
                          <option key={h} value={h}>
                            {h}h
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        aria-label="Move period up"
                        disabled={idx === 0}
                        onClick={() => handleMovePeriod(idx, -1)}
                        className="flex items-center justify-center rounded-full disabled:opacity-30"
                        style={{
                          width: "36px",
                          height: "36px",
                          backgroundColor: "var(--bg-raised)",
                          color: "var(--text-main)",
                        }}
                      >
                        <ArrowUp size={15} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        aria-label="Move period down"
                        disabled={idx === draftPeriods.length - 1}
                        onClick={() => handleMovePeriod(idx, 1)}
                        className="flex items-center justify-center rounded-full disabled:opacity-30"
                        style={{
                          width: "36px",
                          height: "36px",
                          backgroundColor: "var(--bg-raised)",
                          color: "var(--text-main)",
                        }}
                      >
                        <ArrowDown size={15} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove period"
                        onClick={() => handleDeletePeriod(idx)}
                        className="flex items-center justify-center rounded-full"
                        style={{
                          width: "36px",
                          height: "36px",
                          backgroundColor: "var(--bg-raised)",
                          color: "var(--color-danger)",
                        }}
                      >
                        <Trash2 size={15} strokeWidth={1.75} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              disabled={subjects.length === 0}
              onClick={handleAddPeriod}
              className="w-full flex items-center justify-center gap-2 rounded-full text-[15px] font-semibold"
              style={{
                minHeight: "48px",
                backgroundColor: "transparent",
                border: "1px solid var(--border-strong)",
                color: "var(--text-main)",
              }}
            >
              <Plus size={18} strokeWidth={1.75} />
              Add period
            </button>
          </section>

          <button
            type="button"
            disabled={ttSaving}
            onClick={handleSaveTimetable}
            className="w-full rounded-full text-[16px] font-bold transition-opacity active:opacity-85 disabled:opacity-50"
            style={{
              minHeight: "54px",
              backgroundColor: "var(--accent-lime)",
              color: "var(--text-on-lime)",
            }}
          >
            {ttSaving
              ? "Saving…"
              : ttSavedFeedback
              ? "Timetable saved"
              : "Save timetable"}
          </button>
        </div>
      )}

      {/* ====================================================================
          STATUS PICKER SHEET (for Period status pill)
      ==================================================================== */}
      {statusPickerIdx !== null && scheduledPeriods[statusPickerIdx] && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setStatusPickerIdx(null)}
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
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p
                  className="text-[13px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Period {scheduledPeriods[statusPickerIdx]!.period} ·{" "}
                  {scheduledPeriods[statusPickerIdx]!.hours}h
                </p>
                <h3
                  className="font-bold truncate"
                  style={{
                    fontSize: "var(--text-heading)",
                    color: "var(--text-main)",
                  }}
                >
                  {formatSubjectDisplayName(
                    resolveSubject(
                      scheduledPeriods[statusPickerIdx]!.subjectId
                    )?.name ?? scheduledPeriods[statusPickerIdx]!.subjectId
                  )}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close status picker"
                onClick={() => setStatusPickerIdx(null)}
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

            <div className="space-y-2">
              {STATUS_PICKER_OPTIONS.map((opt) => {
                const selected =
                  (draftStatuses[statusPickerIdx] ?? "present") === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setDraftStatuses((prev) => ({
                        ...prev,
                        [statusPickerIdx]: opt.value,
                      }));
                      setDailySavedFeedback(false);
                      setStatusPickerIdx(null);
                    }}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-2xl text-left transition-opacity active:opacity-80"
                    style={{
                      minHeight: "56px",
                      backgroundColor: selected
                        ? "var(--bg-raised)"
                        : "transparent",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <div>
                      <p
                        className="text-[16px] font-medium"
                        style={{
                          color:
                            opt.value === "absent"
                              ? "var(--color-danger)"
                              : "var(--text-main)",
                        }}
                      >
                        {opt.label}
                      </p>
                      <p
                        className="text-[13px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {opt.desc}
                      </p>
                    </div>
                    {selected && (
                      <Check
                        size={18}
                        strokeWidth={1.75}
                        style={{ color: "var(--text-main)" }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          HOLIDAY OVERRIDE SHEET
      ==================================================================== */}
      {holidaySheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setHolidaySheetOpen(false)}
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
            <div className="flex items-center justify-between">
              <h3
                className="font-bold"
                style={{ fontSize: "var(--text-heading)" }}
              >
                {activeOverride?.kind === "holiday"
                  ? "Holiday active"
                  : "Mark as holiday"}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setHolidaySheetOpen(false)}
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

            <p
              className="text-[13px]"
              style={{ color: "var(--text-secondary)" }}
            >
              {formatDateWithWeekday(selectedDate)}
            </p>

            {activeOverride?.kind !== "holiday" && (
              <input
                type="text"
                placeholder="Reason (e.g. Rain holiday, Strike)"
                value={holidayReason}
                onChange={(e) => setHolidayReason(e.target.value)}
                className="w-full rounded-2xl px-4 text-[15px] focus:outline-none"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              />
            )}

            <button
              type="button"
              disabled={dailySaving}
              onClick={handleToggleHolidayConfirm}
              className="w-full rounded-full text-[16px] font-bold"
              style={{
                minHeight: "52px",
                backgroundColor: "var(--accent-lime)",
                color: "var(--text-on-lime)",
              }}
            >
              {activeOverride?.kind === "holiday"
                ? "Remove holiday override"
                : "Confirm holiday"}
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          CLONE WEEKDAY SHEET
      ==================================================================== */}
      {cloneSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setCloneSheetOpen(false)}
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
            <div className="flex items-center justify-between">
              <div>
                <h3
                  className="font-bold"
                  style={{ fontSize: "var(--text-heading)" }}
                >
                  Clone weekday timetable
                </h3>
                <p
                  className="text-[13px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Apply another weekday’s schedule to{" "}
                  {formatDateWithWeekday(selectedDate)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setCloneSheetOpen(false)}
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

            <div className="grid grid-cols-5 gap-2">
              {CLONE_WEEKDAYS.map((wd) => {
                const active =
                  activeOverride?.kind === "follow_weekday" &&
                  activeOverride.weekday === wd;
                return (
                  <button
                    key={wd}
                    type="button"
                    disabled={dailySaving}
                    onClick={() => handleCloneWeekday(wd)}
                    className="rounded-2xl text-[14px] font-semibold"
                    style={{
                      minHeight: "48px",
                      backgroundColor: active
                        ? "var(--accent-lime)"
                        : "var(--bg-raised)",
                      color: active ? "var(--text-on-lime)" : "var(--text-main)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    {WEEKDAY_SHORT_LABELS[wd]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
