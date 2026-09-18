import { describe, expect, it } from "vitest";
import { violationCyclePeriod } from "@ncu-mis-badminton/shared";

describe("shared violation cycle", () => {
  it("uses the same fixed two-month boundaries for September and November", () => {
    expect(violationCyclePeriod(new Date("2026-09-18T00:00:00.000Z"))).toEqual({
      startAt: new Date("2026-08-31T16:00:00.000Z"),
      endAt: new Date("2026-10-31T16:00:00.000Z"),
    });
    expect(violationCyclePeriod(new Date("2026-11-01T00:00:00.000Z"))).toEqual({
      startAt: new Date("2026-10-31T16:00:00.000Z"),
      endAt: new Date("2026-12-31T16:00:00.000Z"),
    });
  });
});
