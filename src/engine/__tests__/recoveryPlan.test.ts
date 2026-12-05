import { describe, it, expect } from "vitest";
import {
  hoursNeededForTarget,
  meetsTarget,
  projectOverallEarliestRecovery,
  projectOverallByTargetDate,
  projectSubjectsRecovery,
  buildRecoveryPlan,
} from "../recoveryPlan.js";
import type { Subject } from "../types.js";
import type { CalendarOverrides, Timetable } from "../types2.js";

// Simple representative 5-day + Sat timetable
const TIMETABLE: Timetable = {
  mon: [
    { period: 1, subjectId: "PCCST501", hours: 2 },
    { period: 2, subjectId: "PBCAT504", hours: 2 },
    { period: 3, subjectId: "PLT-2026", hours: 1 },
  ],
  tue: [
    { period: 1, subjectId: "PCCAT502", hours: 2 },
    { period: 2, subjectId: "PLT-2026", hours: 2 },
    { period: 3, subjectId: "PCCST503", hours: 1 },
  ],
  wed: [
    { period: 1, subjectId: "PCCAL507", hours: 3 },
    { period: 2, subjectId: "PBCAT504", hours: 2 },
  ],
  thu: [
    { period: 1, subjectId: "PCCST501", hours: 2 },
    { period: 2, subjectId: "PLT-2026", hours: 1 },
    { period: 3, subjectId: "PCCST503", hours: 2 },
  ],
  fri: [
    { period: 1, subjectId: "PCCAT502", hours: 2 },
    { period: 2, subjectId: "PEAIT523", hours: 2 },
    { period: 3, subjectId: "PLT-2026", hours: 1 },
  ],
  sat: [
    { period: 1, subjectId: "PCCST501", hours: 1 },
    { period: 2, subjectId: "PBCAT504", hours: 1 },
  ],
};

const SUBJECTS: Subject[] = [
  {
    id: "PCCST501",
    code: "PCCST501",
    name: "COMPUTER NETWORKS",
    kind: "theory",
    attended: 64,
    total: 79, // 81.0%
    hoursPerSession: 1,
  },
  {
    id: "PCCAT502",
    code: "PCCAT502",
    name: "INTRODUCTION TO AI",
    kind: "theory",
    attended: 63,
    total: 75, // 84.0%
    hoursPerSession: 1,
  },
  {
    id: "PCCST503",
    code: "PCCST503",
    name: "MACHINE LEARNING",
    kind: "theory",
    attended: 63,
    total: 78, // 80.7%
    hoursPerSession: 1,
  },
  {
    id: "PBCAT504",
    code: "PBCAT504",
    name: "ADVANCED GRAPH ALGORITHM",
    kind: "theory",
    attended: 69,
    total: 87, // 79.3%
    hoursPerSession: 1,
  },
  {
    id: "PEAIT523",
    code: "PEAIT523",
    name: "HEALTHCARE ANALYTICS",
    kind: "theory",
    attended: 46,
    total: 48, // 95.8%
    hoursPerSession: 1,
  },
  {
    id: "PCCAL507",
    code: "PCCAL507",
    name: "AI ALGORITHMS LAB",
    kind: "lab",
    attended: 33,
    total: 36, // 91.6%
    hoursPerSession: 3,
  },
  {
    id: "PCCSL508",
    code: "PCCSL508",
    name: "MACHINE LEARNING LAB",
    kind: "lab",
    attended: 30,
    total: 33, // 90.9%
    hoursPerSession: 3,
  },
  {
    id: "PLT-2026",
    code: "PLT-2026",
    name: "PLACEMENT TRAINING",
    kind: "theory",
    attended: 39,
    total: 53, // 73.5% (< 75%)
    hoursPerSession: 1,
  },
];

describe("hoursNeededForTarget & meetsTarget", () => {
  it("returns 0 when already at or above target", () => {
    expect(hoursNeededForTarget(407, 489, 75)).toBe(0);
    expect(hoursNeededForTarget(42, 56, 75)).toBe(0);
    expect(hoursNeededForTarget(46, 48, 90)).toBe(0);
    expect(hoursNeededForTarget(0, 0, 75)).toBe(0);
    expect(meetsTarget(407, 489, 75)).toBe(true);
    expect(meetsTarget(407, 489, 85)).toBe(false);
  });

  it("computes exact consecutive hours for 75%, 80%, 85%, 90%", () => {
    // 39/53 -> 42/56 = 75.0%
    expect(hoursNeededForTarget(39, 53, 75)).toBe(3);

    // 407/489 -> target 85%: ceil((85*489 - 100*407)/15) = ceil(865/15) = 58
    // 464/546 = 84.98%, 465/547 = 85.009%
    expect(hoursNeededForTarget(407, 489, 85)).toBe(58);

    // 69/87 -> target 85%: ceil((85*87 - 100*69)/15) = ceil(495/15) = 33
    // (69+33)/(87+33) = 102/120 = 85.0%
    expect(hoursNeededForTarget(69, 87, 85)).toBe(33);

    // 407/489 -> target 90%: ceil((90*489 - 100*407)/10) = ceil(3310/10) = 331
    expect(hoursNeededForTarget(407, 489, 90)).toBe(331);
  });

  it("handles targetPercent >= 100 safely without infinite loops", () => {
    expect(hoursNeededForTarget(10, 10, 100)).toBe(0);
    expect(hoursNeededForTarget(9, 10, 100)).toBe(Infinity);
  });

  it("throws on invalid hours", () => {
    expect(() => hoursNeededForTarget(-1, 10, 75)).toThrow();
    expect(() => hoursNeededForTarget(11, 10, 75)).toThrow();
  });
});

describe("projectOverallEarliestRecovery", () => {
  it("returns 0 days and null date when overall already meets target", () => {
    const res = projectOverallEarliestRecovery(
      407,
      489,
      75,
      "2026-11-12",
      TIMETABLE,
      {}
    );
    expect(res.hoursNeeded).toBe(0);
    expect(res.workingDaysNeeded).toBe(0);
    expect(res.reachedDate).toBeNull();
    expect(res.projectedPercentage).toBe("83.2");
  });

  it("skips 2nd Saturday, Sundays, and custom holiday overrides when projecting earliest date", () => {
    // 2026-11-12 is Thursday (5h), 2026-11-13 is Friday (5h),
    // 2026-11-14 is 2nd Saturday (holiday), 2026-11-15 is Sunday (holiday),
    // 2026-11-16 is Monday (5h)
    // Suppose 39/53 needs 3h to hit 75%: reached on day 1 (2026-11-12, 5h)
    const fast = projectOverallEarliestRecovery(
      39,
      53,
      75,
      "2026-11-12",
      TIMETABLE,
      {}
    );
    expect(fast.hoursNeeded).toBe(3);
    expect(fast.workingDaysNeeded).toBe(1);
    expect(fast.reachedDate).toBe("2026-11-12");

    // If 2026-11-12 is marked holiday, skip Thu (holiday), walk Fri 13th (5h),
    // skip 2nd Sat 14th, skip Sun 15th, Mon 16th (5h -> total 10h)
    const overrides: CalendarOverrides = {
      "2026-11-12": { kind: "holiday", reason: "Rain" },
    };
    const res = projectOverallEarliestRecovery(
      70,
      100, // needs 20h for 75% (since (70+20)/(100+20) = 90/120 = 75%)? Wait: (75*100 - 100*70)/25 = 20h
      75,
      "2026-11-12",
      TIMETABLE,
      overrides
    );
    expect(res.hoursNeeded).toBe(20);
    // Walk from 2026-11-12 with 12th holiday:
    // Fri 13: 5h (5)
    // Sat 14 (2nd Sat): skip
    // Sun 15: skip
    // Mon 16: 5h (10)
    // Tue 17: 5h (15)
    // Wed 18: 5h (20) -> reachedDate = 2026-11-18, 4 working days
    expect(res.workingDaysNeeded).toBe(4);
    expect(res.reachedDate).toBe("2026-11-18");
  });

  it("caps walk at maxWalkDays when target is unreachable within horizon", () => {
    const res = projectOverallEarliestRecovery(
      407,
      489,
      90, // needs 331h
      "2026-11-12",
      TIMETABLE,
      {},
      { maxWalkDays: 14 }
    );
    expect(res.hoursNeeded).toBe(331);
    expect(res.reachableWithinCap).toBe(false);
    expect(res.reachedDate).toBeNull();
    expect(res.workingDaysNeeded).toBe(Infinity);
  });
});

describe("projectOverallByTargetDate", () => {
  it("identifies achievable target date with spare hours", () => {
    // 2026-11-12 (Thu 5h) to 2026-11-27 (Fri):
    // Week 1: Thu 12 (5), Fri 13 (5), Sat 14 (2nd Sat holiday), Sun 15 (off) = 10h, 2 days
    // Week 2: Mon 16 (5), Tue 17 (5), Wed 18 (5), Thu 19 (5), Fri 20 (5), Sat 21 (3rd Sat, 2h), Sun 22 (off) = 27h, 6 days
    // Week 3: Mon 23 (5), Tue 24 (5), Wed 25 (5), Thu 26 (5), Fri 27 (5) = 25h, 5 days
    // Total = 13 working days, 62 hours!
    // 407/489 targeting 85% needs 58h -> achievable with 4h spare!
    const res = projectOverallByTargetDate(
      407,
      489,
      85,
      "2026-11-12",
      "2026-11-27",
      TIMETABLE,
      {}
    );
    expect(res.availableDays).toBe(13);
    expect(res.availableHours).toBe(62);
    expect(res.hoursNeeded).toBe(58);
    expect(res.achievable).toBe(true);
    expect(res.spareHours).toBe(4);
    expect(res.projectedPercentage).toBe("85.0");
  });

  it("identifies unreachable target date and computes max reachable % and shortfall", () => {
    // Up to 2026-11-20: Thu 12 (5), Fri 13 (5), Mon 16..Fri 20 (25) = 35h available
    // 407/489 + 35 = 442 / 524 = 84.351% -> "84.3"
    const res = projectOverallByTargetDate(
      407,
      489,
      85,
      "2026-11-12",
      "2026-11-20",
      TIMETABLE,
      {}
    );
    expect(res.availableHours).toBe(35);
    expect(res.achievable).toBe(false);
    expect(res.maxReachablePercentage).toBe("84.3");
    expect(res.shortfallPoints).toBe("0.7");
  });

  it("skips loggedDates so today is not double-counted when already logged", () => {
    const res = projectOverallByTargetDate(
      407,
      489,
      85,
      "2026-11-12",
      "2026-11-20",
      TIMETABLE,
      {},
      { loggedDates: new Set(["2026-11-12"]) }
    );
    // Excludes Thu 12 (5h) -> 30h available
    expect(res.availableHours).toBe(30);
  });
});

describe("projectSubjectsRecovery & buildRecoveryPlan", () => {
  it("pins <75% at-risk subject first even when target is 75%", () => {
    const plan = buildRecoveryPlan(SUBJECTS, 75, "2026-11-12", TIMETABLE, {});
    expect(plan.earliest.hoursNeeded).toBe(0);
    expect(plan.subjects).toHaveLength(1);

    const plt = plan.subjects[0]!;
    expect(plt.subjectId).toBe("PLT-2026");
    expect(plt.isAtRisk).toBe(true);
    expect(plt.goalPercent).toBe(75);
    expect(plt.hoursNeeded).toBe(3);
    // Thu 12 (+1h -> 1), Fri 13 (+1h -> 2), Mon 16 (+1h -> 3)
    expect(plt.reachedDate).toBe("2026-11-16");
    expect(plt.hasScheduledSlots).toBe(true);
  });

  it("includes all subjects below personal target (85%) with at-risk pinned first", () => {
    const items = projectSubjectsRecovery(
      SUBJECTS,
      85,
      "2026-11-12",
      TIMETABLE,
      {}
    );
    // Below 85%: PLT-2026 (73.5%, at-risk -> recovers to 75%), PBCAT504 (79.3%), PCCST503 (80.7%), PCCST501 (81.0%), PCCAT502 (84.0%)
    // Above 85%: PEAIT523 (95.8%), PCCAL507 (91.6%), PCCSL508 (90.9%)
    expect(items.map((i) => i.subjectId)).toEqual([
      "PLT-2026",
      "PBCAT504",
      "PCCST503",
      "PCCST501",
      "PCCAT502",
    ]);
    expect(items[0]!.isAtRisk).toBe(true);
    expect(items[0]!.goalPercent).toBe(75);
    expect(items[0]!.hoursNeeded).toBe(3);

    expect(items[1]!.isAtRisk).toBe(false);
    expect(items[1]!.goalPercent).toBe(85);
    expect(items[1]!.hoursNeeded).toBe(33);
    expect(items[1]!.reachedDate).not.toBeNull();
  });

  it("reports hasScheduledSlots = false cleanly when a below-target subject is not on timetable", () => {
    const orphanSubject: Subject[] = [
      {
        id: "ORPHAN101",
        code: "ORPHAN101",
        name: "UNSCHEDULED LAB",
        kind: "lab",
        attended: 6,
        total: 10, // 60% -> needs 6h for 75%
        hoursPerSession: 3,
      },
    ];
    const items = projectSubjectsRecovery(
      orphanSubject,
      75,
      "2026-11-12",
      TIMETABLE,
      {}
    );
    expect(items).toHaveLength(1);
    expect(items[0]!.hasScheduledSlots).toBe(false);
    expect(items[0]!.reachedDate).toBeNull();
    expect(items[0]!.hoursNeeded).toBe(6);
  });
});
