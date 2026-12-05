/**
 * Recovery Plan engine — pure, integer-math forward projections using the
 * student's real weekly timetable and calendar overrides.
 *
 * Zero runtime dependencies. Never calls `new Date()`.
 */

import type { Subject } from "./types.js";
import type { CalendarOverrides, Timetable } from "./types2.js";
import { addDaysToDate, getScheduledPeriodsForDate } from "./calendar.js";
import { isSafe } from "./attendance.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface OverallRecoveryEarliest {
  mode: "earliest";
  targetPercent: number;
  hoursNeeded: number;
  workingDaysNeeded: number;
  scheduledHoursAcrossDays: number;
  reachedDate: string | null;
  reachableWithinCap: boolean;
  projectedPercentage: string;
  endOfDayPercentage: string;
}

export interface OverallRecoveryByDate {
  mode: "by_date";
  targetPercent: number;
  targetDate: string;
  hoursNeeded: number;
  availableDays: number;
  availableHours: number;
  achievable: boolean;
  spareHours: number;
  projectedPercentage: string;
  maxReachablePercentage: string;
  shortfallPoints: string;
}

export interface SubjectRecoveryItem {
  subjectId: string;
  code: string;
  name: string;
  attended: number;
  total: number;
  currentPercentage: string;
  isAtRisk: boolean;
  goalPercent: number;
  hoursNeeded: number;
  workingDaysNeeded: number;
  reachedDate: string | null;
  hasScheduledSlots: boolean;
  reachableWithinCap: boolean;
}

export interface RecoveryPlanOptions {
  /** ISO dates already logged (e.g. today if already logged) so they aren't double-counted. */
  loggedDates?: ReadonlySet<string>;
  /** Optional target deadline ISO date ("YYYY-MM-DD"). */
  targetDate?: string;
  /** Forward-walk day cap for open-ended recovery (default 180). */
  maxWalkDays?: number;
}

export interface RecoveryPlanResult {
  overall: {
    attended: number;
    total: number;
    currentPercentage: string;
  };
  earliest: OverallRecoveryEarliest;
  byDate: OverallRecoveryByDate | null;
  subjects: SubjectRecoveryItem[];
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const DEFAULT_MAX_WALK_DAYS = 180;
const TARGET_DATE_MAX_DAYS = 366;

/** Validates non-negative whole hours with attended <= total. */
function validateSubjectHours(attended: number, total: number, context = ""): void {
  const tag = context ? ` (${context})` : "";
  if (!Number.isInteger(attended) || !Number.isInteger(total)) {
    throw new Error(
      `Hours must be whole numbers${tag}. Got attended=${attended}, total=${total}.`
    );
  }
  if (attended < 0 || total < 0) {
    throw new Error(
      `Hours cannot be negative${tag}. Got attended=${attended}, total=${total}.`
    );
  }
  if (attended > total) {
    throw new Error(
      `attended (${attended}) cannot exceed total (${total})${tag}.`
    );
  }
}

/** Integer-truncated thousandths (e.g., 832 for 83.2%). */
function toThousandths(attended: number, total: number): number {
  if (total === 0) return 0;
  return Math.floor((attended * 1000) / total);
}

/** Display percentage with 1 decimal place, truncated (no rounding up). */
function toPercentageString(attended: number, total: number): string {
  if (total === 0) return "0.0";
  const thousandths = toThousandths(attended, total);
  const whole = Math.floor(thousandths / 10);
  const frac = thousandths % 10;
  return `${whole}.${frac}`;
}

/**
 * Scales `targetPercent` into integer numerator/denominator `(num, den)` so
 * `attended / total >= num / den` uses exact integer cross-multiplication.
 */
function scaleTarget(targetPercent: number): { num: number; den: number } {
  if (!Number.isFinite(targetPercent)) {
    throw new Error(`Invalid targetPercent: ${targetPercent}.`);
  }
  if (Number.isInteger(targetPercent)) {
    return { num: targetPercent, den: 100 };
  }
  // Support fractional percentages (e.g. 82.5) via integer tenths
  return { num: Math.round(targetPercent * 10), den: 1000 };
}

/** Returns true if `attended / total >= targetPercent / 100` (with 0/0 treated as meeting target). */
export function meetsTarget(
  attended: number,
  total: number,
  targetPercent: number
): boolean {
  validateSubjectHours(attended, total);
  if (targetPercent <= 0 || total === 0) return true;
  if (targetPercent >= 100) return attended === total;
  const { num, den } = scaleTarget(targetPercent);
  return den * attended >= num * total;
}

/**
 * Returns the minimum consecutive attended hours `k >= 0` needed so that
 * `(attended + k) / (total + k) >= targetPercent / 100`.
 *
 * Returns `0` if already at or above target (or if `total === 0`),
 * and `Infinity` if `targetPercent >= 100` while `attended < total`.
 */
export function hoursNeededForTarget(
  attended: number,
  total: number,
  targetPercent: number
): number {
  validateSubjectHours(attended, total);
  if (targetPercent <= 0 || total === 0) return 0;

  if (targetPercent >= 100) {
    return attended === total ? 0 : Infinity;
  }

  const { num, den } = scaleTarget(targetPercent);
  const deficit = num * total - den * attended;
  if (deficit <= 0) return 0;

  const step = den - num; // > 0 since targetPercent < 100
  return Math.floor((deficit + step - 1) / step);
}

/**
 * Walks forward from `startDate` through unlogged working days (skipping Sundays,
 * 2nd/4th Saturdays, and holiday overrides) to compute the earliest date overall
 * attendance reaches `targetPercent`.
 */
export function projectOverallEarliestRecovery(
  attended: number,
  total: number,
  targetPercent: number,
  startDate: string,
  timetable: Timetable,
  calendarOverrides: CalendarOverrides,
  options: RecoveryPlanOptions = {}
): OverallRecoveryEarliest {
  const hoursNeeded = hoursNeededForTarget(attended, total, targetPercent);
  const currentPct = toPercentageString(attended, total);

  if (hoursNeeded === 0) {
    return {
      mode: "earliest",
      targetPercent,
      hoursNeeded: 0,
      workingDaysNeeded: 0,
      scheduledHoursAcrossDays: 0,
      reachedDate: null,
      reachableWithinCap: true,
      projectedPercentage: currentPct,
      endOfDayPercentage: currentPct,
    };
  }

  if (!Number.isFinite(hoursNeeded)) {
    return {
      mode: "earliest",
      targetPercent,
      hoursNeeded,
      workingDaysNeeded: Infinity,
      scheduledHoursAcrossDays: 0,
      reachedDate: null,
      reachableWithinCap: false,
      projectedPercentage: currentPct,
      endOfDayPercentage: currentPct,
    };
  }

  const maxWalkDays = options.maxWalkDays ?? DEFAULT_MAX_WALK_DAYS;
  const loggedDates = options.loggedDates;

  let workingDays = 0;
  let scheduledHours = 0;
  let reachedDate: string | null = null;

  for (let offset = 0; offset < maxWalkDays; offset++) {
    const dateStr = addDaysToDate(startDate, offset);
    if (loggedDates?.has(dateStr)) continue;

    const periods = getScheduledPeriodsForDate(
      dateStr,
      timetable,
      calendarOverrides
    );
    if (periods.length === 0) continue;

    const dayHours = periods.reduce((sum, p) => sum + p.hours, 0);
    if (dayHours <= 0) continue;

    workingDays += 1;
    scheduledHours += dayHours;

    if (scheduledHours >= hoursNeeded) {
      reachedDate = dateStr;
      break;
    }
  }

  const reachableWithinCap = reachedDate !== null;

  return {
    mode: "earliest",
    targetPercent,
    hoursNeeded,
    workingDaysNeeded: reachableWithinCap ? workingDays : Infinity,
    scheduledHoursAcrossDays: scheduledHours,
    reachedDate,
    reachableWithinCap,
    projectedPercentage: toPercentageString(
      attended + hoursNeeded,
      total + hoursNeeded
    ),
    endOfDayPercentage: toPercentageString(
      attended + scheduledHours,
      total + scheduledHours
    ),
  };
}

/**
 * Evaluates whether `targetPercent` can be reached on or before `targetDate`
 * given all upcoming unlogged working days up to `targetDate`.
 */
export function projectOverallByTargetDate(
  attended: number,
  total: number,
  targetPercent: number,
  startDate: string,
  targetDate: string,
  timetable: Timetable,
  calendarOverrides: CalendarOverrides,
  options: RecoveryPlanOptions = {}
): OverallRecoveryByDate {
  const hoursNeeded = hoursNeededForTarget(attended, total, targetPercent);
  const loggedDates = options.loggedDates;
  const cap = Math.max(
    options.maxWalkDays ?? TARGET_DATE_MAX_DAYS,
    TARGET_DATE_MAX_DAYS
  );

  let availableDays = 0;
  let availableHours = 0;

  if (targetDate >= startDate) {
    for (let offset = 0; offset < cap; offset++) {
      const dateStr = addDaysToDate(startDate, offset);
      if (dateStr > targetDate) break;
      if (loggedDates?.has(dateStr)) continue;

      const periods = getScheduledPeriodsForDate(
        dateStr,
        timetable,
        calendarOverrides
      );
      if (periods.length === 0) continue;

      const dayHours = periods.reduce((sum, p) => sum + p.hours, 0);
      if (dayHours <= 0) continue;

      availableDays += 1;
      availableHours += dayHours;
    }
  }

  const maxAttended = attended + availableHours;
  const maxTotal = total + availableHours;
  const maxReachablePercentage = toPercentageString(maxAttended, maxTotal);

  const achievable =
    hoursNeeded === 0 ||
    (Number.isFinite(hoursNeeded) && availableHours >= hoursNeeded);

  const spareHours = achievable
    ? Math.max(0, availableHours - hoursNeeded)
    : 0;

  const projectedPercentage = achievable
    ? toPercentageString(attended + hoursNeeded, total + hoursNeeded)
    : maxReachablePercentage;

  const targetThousandths = Math.round(targetPercent * 10);
  const maxThousandths = toThousandths(maxAttended, maxTotal);
  const shortfallTenths = Math.max(0, targetThousandths - maxThousandths);
  const shortfallPoints = `${Math.floor(shortfallTenths / 10)}.${
    shortfallTenths % 10
  }`;

  return {
    mode: "by_date",
    targetPercent,
    targetDate,
    hoursNeeded,
    availableDays,
    availableHours,
    achievable,
    spareHours,
    projectedPercentage,
    maxReachablePercentage,
    shortfallPoints,
  };
}

/**
 * Computes per-subject recovery projections for every subject currently below
 * `targetPercent` (always including subjects `< 75%`).
 *
 * - At-risk (`< 75%`) subjects compute hours & earliest date to become safe (`75%`).
 * - Other below-target subjects compute hours & earliest date to reach `targetPercent`.
 * - Results are ordered with at-risk subjects pinned first (lowest % first),
 *   followed by other below-target subjects (lowest % first).
 */
export function projectSubjectsRecovery(
  subjects: Subject[],
  targetPercent: number,
  startDate: string,
  timetable: Timetable,
  calendarOverrides: CalendarOverrides,
  options: RecoveryPlanOptions = {}
): SubjectRecoveryItem[] {
  const maxWalkDays = options.maxWalkDays ?? DEFAULT_MAX_WALK_DAYS;
  const loggedDates = options.loggedDates;

  const belowTarget: Array<{
    subject: Subject;
    isAtRisk: boolean;
    goalPercent: number;
    hoursNeeded: number;
  }> = [];

  for (const s of subjects) {
    validateSubjectHours(s.attended, s.total, s.id);
    const safe75 = isSafe(s.attended, s.total);
    const isAtRisk = !safe75;
    const atPersonalTarget = meetsTarget(s.attended, s.total, targetPercent);

    if (!isAtRisk && atPersonalTarget) continue;

    const goalPercent = isAtRisk ? 75 : targetPercent;
    const needed = hoursNeededForTarget(s.attended, s.total, goalPercent);
    if (needed === 0) continue;

    belowTarget.push({
      subject: s,
      isAtRisk,
      goalPercent,
      hoursNeeded: needed,
    });
  }

  if (belowTarget.length === 0) return [];

  // Map tracking progress per subject during a single calendar pass
  const accum = new Map<
    string,
    {
      hours: number;
      days: number;
      reachedDate: string | null;
      hasSlots: boolean;
    }
  >();

  for (const item of belowTarget) {
    accum.set(item.subject.id, {
      hours: 0,
      days: 0,
      reachedDate: null,
      hasSlots: false,
    });
  }

  const remainingToFind = new Set(belowTarget.map((b) => b.subject.id));

  for (let offset = 0; offset < maxWalkDays && remainingToFind.size > 0; offset++) {
    const dateStr = addDaysToDate(startDate, offset);
    if (loggedDates?.has(dateStr)) continue;

    const periods = getScheduledPeriodsForDate(
      dateStr,
      timetable,
      calendarOverrides
    );
    if (periods.length === 0) continue;

    // Tally day hours per subject (matching either subject.id or subject.code)
    for (const item of belowTarget) {
      const s = item.subject;
      if (!remainingToFind.has(s.id)) continue;

      const codeUpper = s.code.toUpperCase();
      let daySubjHours = 0;
      for (const p of periods) {
        if (
          p.subjectId === s.id ||
          p.subjectId.toUpperCase() === codeUpper
        ) {
          daySubjHours += p.hours;
        }
      }

      if (daySubjHours <= 0) continue;

      const state = accum.get(s.id)!;
      state.hasSlots = true;
      state.days += 1;
      state.hours += daySubjHours;

      if (Number.isFinite(item.hoursNeeded) && state.hours >= item.hoursNeeded) {
        state.reachedDate = dateStr;
        remainingToFind.delete(s.id);
      }
    }
  }

  const results: SubjectRecoveryItem[] = belowTarget.map((item) => {
    const state = accum.get(item.subject.id)!;
    const reachableWithinCap = state.reachedDate !== null;
    return {
      subjectId: item.subject.id,
      code: item.subject.code,
      name: item.subject.name,
      attended: item.subject.attended,
      total: item.subject.total,
      currentPercentage: toPercentageString(
        item.subject.attended,
        item.subject.total
      ),
      isAtRisk: item.isAtRisk,
      goalPercent: item.goalPercent,
      hoursNeeded: item.hoursNeeded,
      workingDaysNeeded: reachableWithinCap ? state.days : Infinity,
      reachedDate: state.reachedDate,
      hasScheduledSlots: state.hasSlots,
      reachableWithinCap,
    };
  });

  // Sort: at-risk (<75%) pinned first, then lowest current percentage first
  results.sort((a, b) => {
    if (a.isAtRisk !== b.isAtRisk) return a.isAtRisk ? -1 : 1;
    const pctA = toThousandths(a.attended, a.total);
    const pctB = toThousandths(b.attended, b.total);
    if (pctA !== pctB) return pctA - pctB;
    return b.hoursNeeded - a.hoursNeeded;
  });

  return results;
}

/**
 * Computes the complete Recovery Plan across overall and per-subject views.
 */
export function buildRecoveryPlan(
  subjects: Subject[],
  targetPercent: number,
  startDate: string,
  timetable: Timetable,
  calendarOverrides: CalendarOverrides,
  options: RecoveryPlanOptions = {}
): RecoveryPlanResult {
  let attended = 0;
  let total = 0;
  for (const s of subjects) {
    validateSubjectHours(s.attended, s.total, s.id);
    attended += s.attended;
    total += s.total;
  }

  const earliest = projectOverallEarliestRecovery(
    attended,
    total,
    targetPercent,
    startDate,
    timetable,
    calendarOverrides,
    options
  );

  const byDate = options.targetDate
    ? projectOverallByTargetDate(
        attended,
        total,
        targetPercent,
        startDate,
        options.targetDate,
        timetable,
        calendarOverrides,
        options
      )
    : null;

  const subjectItems = projectSubjectsRecovery(
    subjects,
    targetPercent,
    startDate,
    timetable,
    calendarOverrides,
    options
  );

  return {
    overall: {
      attended,
      total,
      currentPercentage: toPercentageString(attended, total),
    },
    earliest,
    byDate,
    subjects: subjectItems,
  };
}
