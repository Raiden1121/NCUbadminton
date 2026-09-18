import { describe, expect, it } from "vitest";
import {
  buildPenaltyPeriod,
  countViolationsInCurrentCycle,
  isLateCancellation,
  isNoShowEligible,
  penaltyThresholdFor,
  violationCyclePeriod,
  shouldStartPenalty,
} from "../../src/modules/violations/domain/penalty.js";

const now = new Date("2026-09-15T00:00:00.000Z");

describe("violation and penalty rules", () => {
  it("uses the fixed current two-month business cycle", () => {
    expect(violationCyclePeriod(now)).toEqual({
      startAt: new Date("2026-08-31T16:00:00.000Z"),
      endAt: new Date("2026-10-31T16:00:00.000Z"),
    });
    expect(countViolationsInCurrentCycle([
      new Date("2026-08-31T15:59:59.000Z"),
      new Date("2026-08-31T16:00:00.000Z"),
      new Date("2026-10-31T15:59:59.999Z"),
      new Date("2026-10-31T16:00:00.000Z"),
    ], now)).toBe(2);
  });

  it("keeps October in the September-October fixed cycle", () => {
    expect(violationCyclePeriod(new Date("2026-10-15T00:00:00.000Z"))).toEqual({
      startAt: new Date("2026-08-31T16:00:00.000Z"),
      endAt: new Date("2026-10-31T16:00:00.000Z"),
    });
  });

  it("starts a penalty through the end of the current two-month cycle", () => {
    expect(shouldStartPenalty(2, 3)).toBe(false);
    expect(shouldStartPenalty(3, 3)).toBe(true);
    expect(buildPenaltyPeriod({ now })).toEqual({
      startAt: now,
      endAt: new Date("2026-10-31T15:59:59.999Z"),
    });
  });

  it("uses separate thresholds for no-show and late-cancel violations", () => {
    expect(penaltyThresholdFor("NO_SHOW")).toBe(2);
    expect(penaltyThresholdFor("LATE_CANCEL")).toBe(4);
    expect(shouldStartPenalty(2, penaltyThresholdFor("NO_SHOW"))).toBe(true);
    expect(shouldStartPenalty(3, penaltyThresholdFor("LATE_CANCEL"))).toBe(false);
    expect(shouldStartPenalty(4, penaltyThresholdFor("LATE_CANCEL"))).toBe(true);
  });

  it("identifies late cancellations and no-show candidates with grace periods", () => {
    const startsAt = new Date("2026-09-15T02:00:00.000Z");
    expect(isLateCancellation({ now: new Date("2026-09-15T00:59:59.000Z"), startsAt, cutoffMinutes: 60 })).toBe(false);
    expect(isLateCancellation({ now: new Date("2026-09-15T01:00:01.000Z"), startsAt, cutoffMinutes: 60 })).toBe(true);
    expect(isNoShowEligible({ now: new Date("2026-09-15T03:31:00.000Z"), endsAt: new Date("2026-09-15T03:00:00.000Z"), graceMinutes: 30 })).toBe(true);
    expect(isNoShowEligible({ now: new Date("2026-09-15T03:29:00.000Z"), endsAt: new Date("2026-09-15T03:00:00.000Z"), graceMinutes: 30 })).toBe(false);
  });
});
