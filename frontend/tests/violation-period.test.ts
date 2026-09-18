import { describe, expect, it } from "vitest";
import { violationCyclePeriodLabel } from "../src/lib/violation-period.js";

describe("violation cycle presentation", () => {
  it("shows September through October and the cycle end date", () => {
    expect(violationCyclePeriodLabel(new Date(2026, 8, 18))).toBe("9/1 至 10/31");
  });

  it("starts a new fixed cycle in November", () => {
    expect(violationCyclePeriodLabel(new Date(2026, 10, 1))).toBe("11/1 至 12/31");
  });
});
