import { describe, expect, it } from "vitest";
import { effectiveMembership, parseExpectedGraduationAt } from "../../src/modules/membership/domain/graduation.js";

describe("Portal graduation rules", () => {
  it.each([
    ["2027-06-30", "2027-06-30T00:00:00.000Z"],
    ["2027/06/30", "2027-06-30T00:00:00.000Z"],
    ["115/06/30", "2026-06-30T00:00:00.000Z"],
    ["民國115年06月30日", "2026-06-30T00:00:00.000Z"],
  ])("parses a supported graduation date: %s", (value, expected) => {
    expect(parseExpectedGraduationAt({ grad: value })).toEqual(new Date(expected));
  });

  it("checks common Portal aliases and rejects absent or ambiguous values", () => {
    expect(parseExpectedGraduationAt({ expectedGraduationAt: "2028-01-15" })).toEqual(new Date("2028-01-15T00:00:00.000Z"));
    expect(parseExpectedGraduationAt({ graduationDate: "not-a-date" })).toBeNull();
    expect(parseExpectedGraduationAt(null)).toBeNull();
  });

  it("keeps Premium active when Portal does not provide graduation data", () => {
    const now = new Date("2026-09-16T00:00:00.000Z");
    expect(effectiveMembership({
      tier: "PREMIUM",
      premiumExpiresAt: null,
      expectedGraduationAt: null,
      now,
    })).toEqual({ tier: "PREMIUM", expiresAt: null });
  });

  it("does not downgrade Premium from a Portal graduation date", () => {
    const now = new Date("2026-09-16T00:00:00.000Z");
    expect(effectiveMembership({
      tier: "PREMIUM",
      premiumExpiresAt: new Date("2030-01-01T00:00:00.000Z"),
      expectedGraduationAt: new Date("2027-06-30T00:00:00.000Z"),
      now,
    })).toEqual({ tier: "PREMIUM", expiresAt: null });
    expect(effectiveMembership({
      tier: "PREMIUM",
      premiumExpiresAt: new Date("2030-01-01T00:00:00.000Z"),
      expectedGraduationAt: new Date("2026-06-30T00:00:00.000Z"),
      now,
    })).toEqual({ tier: "PREMIUM", expiresAt: null });
  });

  it.each(["ADMIN", "SUPER_ADMIN"] as const)("treats %s as Premium by default", (role) => {
    expect(effectiveMembership({
      role,
      tier: "NORMAL",
      premiumExpiresAt: null,
      expectedGraduationAt: null,
      now: new Date("2026-09-18T00:00:00.000Z"),
    })).toEqual({ tier: "PREMIUM", expiresAt: null });
  });
});
