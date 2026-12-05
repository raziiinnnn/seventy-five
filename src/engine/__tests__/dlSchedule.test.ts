import { describe, it, expect } from "vitest";
import {
  expandDateRange,
  collectScheduledSlotsForDates,
  aggregateHoursBySubject,
} from "../dlSchedule.js";
import type { Timetable } from "../types2.js";

const TIMETABLE: Timetable = {
  thu: [
    { period: 1, subjectId: "PCCST501", hours: 1 },
    { period: 2, subjectId: "PCCSL508", hours: 3 },
  ],
  fri: [
    { period: 1, subjectId: "PCCAT502", hours: 1 },
    { period: 2, subjectId: "PCCST501", hours: 1 },
  ],
};

const SUBJECTS = [
  { id: "sub-cn", code: "PCCST501" },
  { id: "sub-ai", code: "PCCAT502" },
  { id: "sub-mllab", code: "PCCSL508" },
];

describe("dlSchedule helpers", () => {
  it("expands single day and multi-day date ranges cleanly", () => {
    expect(expandDateRange("2026-11-12")).toEqual(["2026-11-12"]);
    expect(expandDateRange("2026-11-12", "2026-11-10")).toEqual(["2026-11-12"]);
    expect(expandDateRange("2026-11-12", "2026-11-14")).toEqual([
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
    ]);
  });

  it("collects and resolves scheduled slots across multiple days while skipping holidays", () => {
    // 2026-11-12 Thu, 2026-11-13 Fri, 2026-11-14 2nd Sat (holiday)
    const dates = expandDateRange("2026-11-12", "2026-11-14");
    const slots = collectScheduledSlotsForDates(dates, TIMETABLE, {}, SUBJECTS);

    expect(slots).toHaveLength(4);
    expect(slots.map((s) => `${s.date}:${s.subjectId}:${s.hours}`)).toEqual([
      "2026-11-12:sub-cn:1",
      "2026-11-12:sub-mllab:3",
      "2026-11-13:sub-ai:1",
      "2026-11-13:sub-cn:1",
    ]);

    expect(aggregateHoursBySubject(slots)).toEqual({
      "sub-cn": 2,
      "sub-mllab": 3,
      "sub-ai": 1,
    });
  });

  it("respects holiday overrides when collecting slots", () => {
    const slots = collectScheduledSlotsForDates(
      ["2026-11-12", "2026-11-13"],
      TIMETABLE,
      { "2026-11-12": { kind: "holiday", reason: "Strike" } },
      SUBJECTS
    );
    expect(slots).toHaveLength(2);
    expect(aggregateHoursBySubject(slots)).toEqual({
      "sub-ai": 1,
      "sub-cn": 1,
    });
  });
});
