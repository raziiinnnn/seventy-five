/**
 * Pure Duty Leave schedule aggregation helpers.
 * Zero runtime dependencies. Never calls `new Date()`.
 */

import type { CalendarOverrides, Timetable } from "./types2.js";
import { addDaysToDate, getScheduledPeriodsForDate } from "./calendar.js";

export interface ScheduledSlotOption {
  key: string;
  date: string;
  period: number;
  subjectId: string;
  hours: number;
}

const MAX_DATE_RANGE_DAYS = 31;

/**
 * Expands an inclusive ISO date range `[startDate, endDate]` into chronological
 * `"YYYY-MM-DD"` strings (capped at 31 days). If `endDate` is omitted or earlier
 * than `startDate`, returns `[startDate]`.
 */
export function expandDateRange(startDate: string, endDate?: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return [];
  if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate <= startDate) {
    return [startDate];
  }

  const dates: string[] = [];
  for (let offset = 0; offset < MAX_DATE_RANGE_DAYS; offset++) {
    const d = addDaysToDate(startDate, offset);
    if (d > endDate) break;
    dates.push(d);
  }
  return dates;
}

/**
 * Collects all scheduled timetable periods across `dates`, resolving timetable
 * period `subjectId`s against known subjects (`id` or `code`).
 */
export function collectScheduledSlotsForDates(
  dates: readonly string[],
  timetable: Timetable,
  calendarOverrides: CalendarOverrides,
  subjects: ReadonlyArray<{ id: string; code: string }>
): ScheduledSlotOption[] {
  const byId = new Set(subjects.map((s) => s.id));
  const idByCode = new Map(subjects.map((s) => [s.code.toUpperCase(), s.id]));

  const slots: ScheduledSlotOption[] = [];
  for (const date of dates) {
    const periods = getScheduledPeriodsForDate(date, timetable, calendarOverrides);
    periods.forEach((p, idx) => {
      const resolvedId = byId.has(p.subjectId)
        ? p.subjectId
        : idByCode.get(p.subjectId.toUpperCase()) ?? p.subjectId;
      slots.push({
        key: `${date}|${p.period}|${idx}`,
        date,
        period: p.period,
        subjectId: resolvedId,
        hours: p.hours,
      });
    });
  }
  return slots;
}

/**
 * Aggregates selected slot hours into a `{ subjectId -> totalHours }` map.
 */
export function aggregateHoursBySubject(
  slots: ReadonlyArray<{ subjectId: string; hours: number }>
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const slot of slots) {
    if (slot.hours <= 0) continue;
    totals[slot.subjectId] = (totals[slot.subjectId] ?? 0) + slot.hours;
  }
  return totals;
}
