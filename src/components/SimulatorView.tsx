/**
 * SimulatorView — Interactive Leave & Weekly Habit Simulator
 * matching docs/ui-reference/simulator.png.
 */

import { useState, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Plus,
  Minus,
  X,
} from "lucide-react";
import {
  isSafe,
  skipBuffer,
  recoveryNeeded,
  simulateLeave,
  whatIfWeekly,
} from "@/engine/attendance";
import type { Weekday } from "@/engine/types2";
import {
  addDaysToDate,
  getWeekdayKey,
  getScheduledPeriodsForDate,
} from "@/engine/calendar";
import {
  useEffectiveSubjects,
  useTimetable,
  useCalendarOverrides,
} from "@/hooks/useAttendanceStore";
import {
  formatPctTruncated,
  formatSubjectDisplayName,
  WEEKDAY_SHORT_LABELS,
} from "@/utils/attendanceFormat";
import { HeaderOverflowMenu } from "@/components/HeaderOverflowMenu";

interface SimulatorViewProps {
  todayDate: string;
}

const FULL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const CAL_HEADER_DAYS = ["M", "T", "W", "T", "F", "S", "S"] as const;
const WEEKDAY_KEYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat"];

const WEEKDAY_OFFSET_FROM_MONDAY: Record<Weekday | "sun", number> = {
  mon: 0,
  tue: 1,
  wed: 2,
  thu: 3,
  fri: 4,
  sat: 5,
  sun: 6,
};

function shiftMonth(yearMonth: string, delta: number): string {
  const year = parseInt(yearMonth.slice(0, 4), 10);
  const month = parseInt(yearMonth.slice(5, 7), 10) - 1;
  const total = year * 12 + month + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return `${nextYear}-${String(nextMonth + 1).padStart(2, "0")}`;
}

function formatMonthTitle(yearMonth: string): string {
  const year = yearMonth.slice(0, 4);
  const monthIdx = parseInt(yearMonth.slice(5, 7), 10) - 1;
  return `${FULL_MONTH_NAMES[monthIdx] ?? ""} ${year}`;
}

interface CalendarCell {
  dateStr: string;
  dayNum: number;
  isToday: boolean;
  isPast: boolean;
  isSunday: boolean;
  isHoliday: boolean;
  isWorking: boolean;
  totalHours: number;
  missedHours: Record<string, number>;
}

export function SimulatorView({ todayDate }: SimulatorViewProps) {
  const subjects = useEffectiveSubjects();
  const timetable = useTimetable();
  const overrides = useCalendarOverrides();

  const [subTab, setSubTab] = useState<"days" | "weekly">("days");
  const [viewMonth, setViewMonth] = useState<string>(() => todayDate.slice(0, 7));
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [customHours, setCustomHours] = useState<Record<string, number>>({});
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [showAllImpact, setShowAllImpact] = useState(false);

  const [habitWeekdays, setHabitWeekdays] = useState<Weekday[]>([]);
  const [habitCustomHours, setHabitCustomHours] = useState<Record<string, number>>({});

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

  // Helper: compute scheduled hours for any working day dateStr
  const getDayScheduleSummary = useMemo(() => {
    return (dateStr: string) => {
      if (!timetable || !overrides) {
        return { totalHours: 0, missedHours: {} as Record<string, number> };
      }
      const periods = getScheduledPeriodsForDate(dateStr, timetable, overrides);
      const missedHours: Record<string, number> = {};
      let totalHours = 0;

      for (const p of periods) {
        const resolvedId = subjectById.has(p.subjectId)
          ? p.subjectId
          : subjectByCode.get(p.subjectId.toUpperCase())?.id;
        if (!resolvedId) continue;
        missedHours[resolvedId] = (missedHours[resolvedId] ?? 0) + p.hours;
        totalHours += p.hours;
      }
      return { totalHours, missedHours };
    };
  }, [timetable, overrides, subjectById, subjectByCode]);

  // Build Monday-first month grid for viewMonth
  const calendarGrid = useMemo(() => {
    if (!timetable || !overrides) return { leadingBlanks: 0, cells: [] as CalendarCell[] };

    const firstDate = `${viewMonth}-01`;
    const leadingBlanks = WEEKDAY_OFFSET_FROM_MONDAY[getWeekdayKey(firstDate)];
    const cells: CalendarCell[] = [];

    for (let offset = 0; offset < 31; offset++) {
      const dateStr = addDaysToDate(firstDate, offset);
      if (dateStr.slice(0, 7) !== viewMonth) break;

      const wk = getWeekdayKey(dateStr);
      const isSunday = wk === "sun";
      const override = overrides[dateStr];
      const { totalHours, missedHours } = getDayScheduleSummary(dateStr);

      const isHoliday =
        !isSunday &&
        (override?.kind === "holiday" || (wk === "sat" && totalHours === 0));
      const isPast = dateStr < todayDate;
      const isWorking = !isSunday && !isHoliday && !isPast && totalHours > 0;

      cells.push({
        dateStr,
        dayNum: offset + 1,
        isToday: dateStr === todayDate,
        isPast,
        isSunday,
        isHoliday,
        isWorking,
        totalHours,
        missedHours,
      });
    }

    return { leadingBlanks, cells };
  }, [viewMonth, todayDate, timetable, overrides, getDayScheduleSummary]);

  // Sum missed hours for all selectedDates + customHours (across any month!)
  const { combinedMissedHours, selectedCalendarHours } = useMemo(() => {
    const map: Record<string, number> = {};
    let calHours = 0;

    for (const dateStr of selectedDates) {
      const { totalHours, missedHours } = getDayScheduleSummary(dateStr);
      calHours += totalHours;
      for (const [sid, hrs] of Object.entries(missedHours)) {
        map[sid] = (map[sid] ?? 0) + hrs;
      }
    }

    for (const [sid, hrs] of Object.entries(customHours)) {
      if (hrs > 0) {
        map[sid] = (map[sid] ?? 0) + hrs;
      }
    }

    return { combinedMissedHours: map, selectedCalendarHours: calHours };
  }, [selectedDates, customHours, getDayScheduleSummary]);

  const leaveSimResult = useMemo(() => {
    if (!subjects) return null;
    return simulateLeave(subjects, combinedMissedHours);
  }, [subjects, combinedMissedHours]);

  // Weekly habit calculations
  const weeklyMissedHours = useMemo(() => {
    const map: Record<string, number> = {};
    if (timetable) {
      for (const wd of habitWeekdays) {
        const periods = timetable[wd] ?? [];
        for (const p of periods) {
          const resolvedId = subjectById.has(p.subjectId)
            ? p.subjectId
            : subjectByCode.get(p.subjectId.toUpperCase())?.id;
          if (!resolvedId) continue;
          map[resolvedId] = (map[resolvedId] ?? 0) + p.hours;
        }
      }
    }
    for (const [sid, hrs] of Object.entries(habitCustomHours)) {
      if (hrs > 0) {
        map[sid] = (map[sid] ?? 0) + hrs;
      }
    }
    return map;
  }, [timetable, habitWeekdays, habitCustomHours, subjectById, subjectByCode]);

  const weeklyResult = useMemo(() => {
    if (!subjects) return null;
    return whatIfWeekly(subjects, weeklyMissedHours);
  }, [subjects, weeklyMissedHours]);

  if (!subjects || !timetable || !overrides || !leaveSimResult || !weeklyResult) {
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

  function toggleDate(dateStr: string) {
    setSelectedDates((prev) =>
      prev.includes(dateStr)
        ? prev.filter((d) => d !== dateStr)
        : [...prev, dateStr]
    );
  }

  function stepCustomHour(subjectId: string, delta: number) {
    setCustomHours((prev) => ({
      ...prev,
      [subjectId]: Math.max(0, (prev[subjectId] ?? 0) + delta),
    }));
  }

  function clearAllSimulations() {
    if (subTab === "days") {
      setSelectedDates([]);
      setCustomHours({});
    } else {
      setHabitWeekdays([]);
      setHabitCustomHours({});
    }
  }

  function toggleHabitWeekday(wd: Weekday) {
    setHabitWeekdays((prev) =>
      prev.includes(wd) ? prev.filter((d) => d !== wd) : [...prev, wd]
    );
  }

  function stepHabitHour(subjectId: string, delta: number) {
    setHabitCustomHours((prev) => ({
      ...prev,
      [subjectId]: Math.max(0, (prev[subjectId] ?? 0) + delta),
    }));
  }

  const overallBeforeAtt = subjects.reduce((s, x) => s + x.attended, 0);
  const overallBeforeTot = subjects.reduce((s, x) => s + x.total, 0);
  const overallBeforePct = formatPctTruncated(overallBeforeAtt, overallBeforeTot);

  const customTotalHours = Object.values(customHours).reduce((s, h) => s + h, 0);
  const totalSimulatedMissed = selectedCalendarHours + customTotalHours;

  // Sort projected impact: at-risk first, then lowest buffer, then lowest percentage
  const sortedImpact = subjects
    .map((s) => {
      const after = leaveSimResult.subjects.find((r) => r.subjectId === s.id)!;
      const beforePct = formatPctTruncated(s.attended, s.total);
      const missed = combinedMissedHours[s.id] ?? 0;
      return { subject: s, after, beforePct, missed };
    })
    .sort((a, b) => {
      if (a.after.safe !== b.after.safe) return a.after.safe ? 1 : -1;
      if (a.after.buffer !== b.after.buffer) return a.after.buffer - b.after.buffer;
      return (combinedMissedHours[b.subject.id] ?? 0) - (combinedMissedHours[a.subject.id] ?? 0);
    });

  const visibleImpact = showAllImpact ? sortedImpact : sortedImpact.slice(0, 2);

  const totalWeeklyMissed = Object.values(weeklyMissedHours).reduce(
    (s, h) => s + h,
    0
  );
  const bottleneckName =
    weeklyResult.failsAt === "overall"
      ? "Overall"
      : formatSubjectDisplayName(
          subjectById.get(weeklyResult.failsAt)?.name ?? weeklyResult.failsAt
        );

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
          Simulator
        </h1>

        <HeaderOverflowMenu
          items={[
            {
              label: "Reset",
              Icon: RotateCcw,
              onClick: clearAllSimulations,
            },
          ]}
        />
      </header>

      {/* Pill Segmented Control (Upcoming days / Weekly habit) */}
      <div
        className="grid grid-cols-2 p-1 rounded-full"
        style={{
          backgroundColor: "var(--bg-raised)",
          border: "1px solid var(--border-hairline)",
        }}
      >
        {(
          [
            { id: "days", label: "Upcoming days" },
            { id: "weekly", label: "Weekly habit" },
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
          UPCOMING DAYS
      ==================================================================== */}
      {subTab === "days" && (
        <div className="space-y-6">
          {/* Pinned Lime Result Card */}
          <section
            className="sticky top-3 z-20 px-5 py-4 flex items-center justify-between gap-3"
            style={{
              backgroundColor: "var(--accent-lime)",
              color: "var(--text-on-lime)",
              borderRadius: "var(--radius-tile)",
            }}
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-[16px] font-bold leading-snug">
                {leaveSimResult.planOk
                  ? "Safe to skip"
                  : totalSimulatedMissed === 0
                  ? "Subject below 75%"
                  : "Unsafe to skip"}
              </p>
              <p className="text-[13px] font-medium leading-snug">
                {totalSimulatedMissed > 0
                  ? `Down from ${overallBeforePct}%`
                  : `Currently ${overallBeforePct}% overall`}
              </p>
            </div>

            <div className="flex items-baseline tabular-nums shrink-0">
              <span
                className="font-extrabold tracking-tight"
                style={{
                  fontSize: "40px",
                  lineHeight: 1,
                  letterSpacing: "-0.02em",
                }}
              >
                {leaveSimResult.overall.percentage}
              </span>
              <span className="text-[20px] font-extrabold ml-0.5">%</span>
            </div>
          </section>

          {/* Select days to skip */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="font-bold tracking-tight"
                style={{
                  fontSize: "var(--text-heading)",
                  color: "var(--text-main)",
                }}
              >
                Select days to skip
              </h2>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => setViewMonth((m) => shiftMonth(m, -1))}
                  className="flex items-center justify-center rounded-full transition-opacity active:opacity-70"
                  style={{
                    width: "32px",
                    height: "32px",
                    color: "var(--text-secondary)",
                  }}
                >
                  <ChevronLeft size={16} strokeWidth={1.75} />
                </button>
                <span
                  className="text-[13px] font-medium tabular-nums"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {formatMonthTitle(viewMonth)}
                </span>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => setViewMonth((m) => shiftMonth(m, 1))}
                  className="flex items-center justify-center rounded-full transition-opacity active:opacity-70"
                  style={{
                    width: "32px",
                    height: "32px",
                    color: "var(--text-secondary)",
                  }}
                >
                  <ChevronRight size={16} strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {/* Single 24px Calendar Card */}
            <div
              className="p-4 space-y-3"
              style={{
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-hairline)",
                borderRadius: "var(--radius-tile)",
              }}
            >
              {/* Weekday column headers */}
              <div className="grid grid-cols-7 text-center">
                {CAL_HEADER_DAYS.map((label, i) => (
                  <span
                    key={i}
                    className="text-[13px] font-medium py-1"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {label}
                  </span>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-y-1.5 gap-x-1">
                {Array.from({ length: calendarGrid.leadingBlanks }).map(
                  (_, i) => (
                    <div key={`blank-${i}`} />
                  )
                )}

                {calendarGrid.cells.map((cell) => {
                  const selected = selectedDates.includes(cell.dateStr);
                  const disabled = !cell.isWorking;

                  let bgColor = "transparent";
                  let textColor = "var(--text-main)";
                  let borderStyle = "1px solid transparent";

                  if (selected) {
                    bgColor = "var(--calendar-selected-bg)";
                    textColor = "var(--calendar-selected-text)";
                  } else if (cell.isToday && cell.isWorking) {
                    borderStyle = "1.5px solid var(--border-strong)";
                  } else if (disabled) {
                    textColor = "var(--text-secondary)";
                  }

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleDate(cell.dateStr)}
                      aria-label={`${cell.dateStr}${
                        cell.isWorking ? `, ${cell.totalHours}h scheduled` : ""
                      }`}
                      aria-pressed={selected}
                      className={`flex flex-col items-center justify-center rounded-xl transition-colors ${
                        cell.isHoliday && !selected ? "bg-hatch-holiday" : ""
                      }`}
                      style={{
                        minHeight: "44px",
                        backgroundColor: bgColor,
                        color: textColor,
                        border: borderStyle,
                        opacity:
                          cell.isPast || cell.isSunday
                            ? 0.35
                            : cell.isHoliday
                            ? 0.65
                            : 1,
                      }}
                    >
                      <span className="text-[14px] font-semibold tabular-nums leading-tight">
                        {cell.dayNum}
                      </span>
                      {cell.isWorking && (
                        <span
                          className="text-[11px] tabular-nums leading-tight"
                          style={{
                            color: selected
                              ? "var(--calendar-selected-text)"
                              : "var(--text-secondary)",
                            opacity: selected ? 0.85 : 1,
                          }}
                        >
                          {cell.totalHours}h
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Footer */}
              <div
                className="flex items-center justify-between pt-3"
                style={{ borderTop: "1px solid var(--divider-inset)" }}
              >
                <span
                  className="text-[13px] tabular-nums"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {selectedDates.length}{" "}
                  {selectedDates.length === 1 ? "day" : "days"} ·{" "}
                  {selectedCalendarHours}h selected
                  {customTotalHours > 0 ? ` + ${customTotalHours}h custom` : ""}
                </span>

                <button
                  type="button"
                  onClick={clearAllSimulations}
                  disabled={
                    selectedDates.length === 0 && customTotalHours === 0
                  }
                  className="text-[13px] font-semibold px-2 py-1 rounded-lg disabled:opacity-35 transition-opacity"
                  style={{ color: "var(--text-main)" }}
                >
                  Clear
                </button>
              </div>
            </div>
          </section>

          {/* Projected impact */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="font-bold tracking-tight"
                style={{
                  fontSize: "var(--text-heading)",
                  color: "var(--text-main)",
                }}
              >
                Projected impact
              </h2>

              {sortedImpact.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllImpact((v) => !v)}
                  className="text-[13px] font-medium inline-flex items-center gap-0.5 py-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span>
                    {showAllImpact
                      ? "Show less"
                      : `See all ${sortedImpact.length}`}
                  </span>
                  <ChevronRight
                    size={14}
                    strokeWidth={1.75}
                    className={showAllImpact ? "rotate-90 transition-transform" : ""}
                  />
                </button>
              )}
            </div>

            <ul className="space-y-2">
              {visibleImpact.map(({ subject, after, beforePct }, idx) => {
                const isDanger = !after.safe;
                const statusLine = isDanger
                  ? `Below 75% · Attend next ${recoveryNeeded(
                      after.attended,
                      after.total
                    )}h`
                  : idx === 0 || (sortedImpact[0] && !sortedImpact[0].after.safe && idx === 1)
                  ? `Lowest buffer · ${after.buffer}h left`
                  : `${after.buffer}h buffer left`;

                return (
                  <li
                    key={subject.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5"
                    style={{
                      minHeight: "72px",
                      borderRadius: "var(--radius-tile)",
                      backgroundColor: isDanger
                        ? "var(--color-danger-surface)"
                        : "var(--bg-card)",
                      border: isDanger
                        ? "1px solid var(--color-danger-border)"
                        : "1px solid var(--border-hairline)",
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
                        {formatSubjectDisplayName(subject.name)}
                      </p>
                      <p
                        className="truncate"
                        style={{
                          fontSize: "var(--text-secondary-size)",
                          color: isDanger
                            ? "var(--color-danger)"
                            : "var(--text-secondary)",
                        }}
                      >
                        {statusLine}
                      </p>
                    </div>

                    <div className="text-right tabular-nums whitespace-nowrap shrink-0 space-y-0.5">
                      <p
                        className="font-semibold leading-tight"
                        style={{
                          fontSize: "var(--text-key)",
                          color: isDanger
                            ? "var(--color-danger)"
                            : "var(--text-main)",
                        }}
                      >
                        {after.percentage}%
                      </p>
                      <p
                        className="leading-tight"
                        style={{
                          fontSize: "var(--text-secondary-size)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        was {beforePct}%
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Secondary Outlined 48pt Pill Button */}
          <button
            type="button"
            onClick={() => setCustomModalOpen(true)}
            className="w-full rounded-full text-[15px] font-semibold transition-opacity active:opacity-80"
            style={{
              minHeight: "48px",
              marginTop: "24px",
              backgroundColor: "transparent",
              border: "1px solid var(--border-strong)",
              color: "var(--text-main)",
            }}
          >
            {customTotalHours > 0
              ? `Custom hours (${customTotalHours}h added)`
              : "Add custom hours"}
          </button>
        </div>
      )}

      {/* ====================================================================
          WEEKLY HABIT
      ==================================================================== */}
      {subTab === "weekly" && (
        <div className="space-y-6">
          {/* Pinned Lime Answer Card */}
          <section
            className="sticky top-3 z-20 px-5 py-4 flex items-center justify-between gap-3"
            style={{
              backgroundColor: "var(--accent-lime)",
              color: "var(--text-on-lime)",
              borderRadius: "var(--radius-tile)",
            }}
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-[16px] font-bold leading-snug">
                {totalWeeklyMissed === 0
                  ? "Weekly habit"
                  : weeklyResult.safeWeeks > 0
                  ? "Safe duration"
                  : "Limit reached"}
              </p>
              <p className="text-[13px] font-medium leading-snug truncate">
                {totalWeeklyMissed === 0
                  ? "Select a repeating weekday or subject below"
                  : `${totalWeeklyMissed}h/wk · Bottleneck: ${bottleneckName}`}
              </p>
            </div>

            <div className="font-extrabold tabular-nums whitespace-nowrap shrink-0 text-[28px]">
              {totalWeeklyMissed === 0
                ? "—"
                : weeklyResult.safeWeeks === Infinity
                ? "∞ wks"
                : `${weeklyResult.safeWeeks} ${
                    weeklyResult.safeWeeks === 1 ? "wk" : "wks"
                  }`}
            </div>
          </section>

          {/* Skip every weekday */}
          <section className="space-y-3">
            <h2
              className="font-bold tracking-tight"
              style={{
                fontSize: "var(--text-heading)",
                color: "var(--text-main)",
              }}
            >
              Skip every weekday
            </h2>

            <div className="grid grid-cols-3 gap-2">
              {WEEKDAY_KEYS.map((wd) => {
                const hrs = (timetable[wd] ?? []).reduce(
                  (s, p) => s + p.hours,
                  0
                );
                const active = habitWeekdays.includes(wd);
                return (
                  <button
                    key={wd}
                    type="button"
                    disabled={hrs === 0}
                    onClick={() => toggleHabitWeekday(wd)}
                    className="flex flex-col items-center justify-center rounded-2xl py-2.5 disabled:opacity-40 transition-colors"
                    style={{
                      minHeight: "56px",
                      backgroundColor: active
                        ? "var(--calendar-selected-bg)"
                        : "var(--bg-card)",
                      color: active
                        ? "var(--calendar-selected-text)"
                        : "var(--text-main)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <span className="text-[14px] font-semibold">
                      Every {WEEKDAY_SHORT_LABELS[wd]}
                    </span>
                    <span
                      className="text-[13px] tabular-nums"
                      style={{
                        color: active
                          ? "var(--calendar-selected-text)"
                          : "var(--text-secondary)",
                        opacity: active ? 0.85 : 1,
                      }}
                    >
                      {hrs}h/wk
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Per-subject weekly sessions */}
          <section className="space-y-3">
            <h2
              className="font-bold tracking-tight"
              style={{
                fontSize: "var(--text-heading)",
                color: "var(--text-main)",
              }}
            >
              Weekly sessions per subject
            </h2>

            <ul className="space-y-2">
              {subjects.map((s) => {
                const customWk = habitCustomHours[s.id] ?? 0;
                const step = Math.max(1, s.hoursPerSession);
                return (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-3 p-4"
                    style={{
                      minHeight: "72px",
                      borderRadius: "var(--radius-tile)",
                      backgroundColor: "var(--bg-card)",
                      border: "1px solid var(--border-hairline)",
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
                        {formatSubjectDisplayName(s.name)}
                      </p>
                      <p
                        className="tabular-nums"
                        style={{
                          fontSize: "var(--text-secondary-size)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {step}h per session
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-label={`Decrease weekly hours for ${s.name}`}
                        disabled={customWk === 0}
                        onClick={() => stepHabitHour(s.id, -step)}
                        className="flex items-center justify-center rounded-full disabled:opacity-35"
                        style={{
                          width: "44px",
                          height: "44px",
                          backgroundColor: "var(--bg-raised)",
                          color: "var(--text-main)",
                        }}
                      >
                        <Minus size={16} strokeWidth={1.75} />
                      </button>
                      <span className="w-10 text-center text-[16px] font-semibold tabular-nums">
                        {customWk}h
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase weekly hours for ${s.name}`}
                        onClick={() => stepHabitHour(s.id, step)}
                        className="flex items-center justify-center rounded-full"
                        style={{
                          width: "44px",
                          height: "44px",
                          backgroundColor: "var(--bg-raised)",
                          color: "var(--text-main)",
                        }}
                      >
                        <Plus size={16} strokeWidth={1.75} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {/* ====================================================================
          CUSTOM HOURS SHEET
      ==================================================================== */}
      {customModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setCustomModalOpen(false)}
        >
          <div
            className="w-full max-w-[440px] max-h-[82dvh] flex flex-col p-6 space-y-4"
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
                  Add custom hours
                </h3>
                <p
                  className="text-[13px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Simulate skipping individual classes
                </p>
              </div>
              <button
                type="button"
                aria-label="Close custom hours"
                onClick={() => setCustomModalOpen(false)}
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

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {subjects.map((s) => {
                const extra = customHours[s.id] ?? 0;
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl"
                    style={{
                      backgroundColor: "var(--bg-raised)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-[15px] font-medium truncate"
                        style={{ color: "var(--text-main)" }}
                      >
                        {formatSubjectDisplayName(s.name)}
                      </p>
                      <p
                        className="text-[13px] tabular-nums"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {s.attended}/{s.total}h
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-label={`Decrease hours for ${s.name}`}
                        disabled={extra === 0}
                        onClick={() => stepCustomHour(s.id, -1)}
                        className="flex items-center justify-center rounded-full disabled:opacity-35"
                        style={{
                          width: "40px",
                          height: "40px",
                          backgroundColor: "var(--bg-card)",
                        }}
                      >
                        <Minus size={15} strokeWidth={1.75} />
                      </button>
                      <span className="w-8 text-center text-[15px] font-semibold tabular-nums">
                        {extra}h
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase hours for ${s.name}`}
                        onClick={() => stepCustomHour(s.id, 1)}
                        className="flex items-center justify-center rounded-full"
                        style={{
                          width: "40px",
                          height: "40px",
                          backgroundColor: "var(--bg-card)",
                        }}
                      >
                        <Plus size={15} strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setCustomModalOpen(false)}
              className="w-full rounded-full text-[16px] font-bold shrink-0"
              style={{
                minHeight: "50px",
                backgroundColor: "var(--accent-lime)",
                color: "var(--text-on-lime)",
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
