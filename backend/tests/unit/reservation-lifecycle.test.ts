import { describe, expect, it } from "vitest";
import {
  effectiveMembershipTier,
  frozenOrder,
  isActiveReservation,
} from "../../src/modules/reservations/domain/reservation-lifecycle.js";

describe("reservation lifecycle", () => {
  it("only treats confirmed and waitlisted reservations as active", () => {
    expect(isActiveReservation("CONFIRMED")).toBe(true);
    expect(isActiveReservation("WAITLISTED")).toBe(true);
    expect(isActiveReservation("CANCELLED")).toBe(false);
    expect(isActiveReservation("CHECKED_IN")).toBe(false);
  });

  it("keeps frozen rank order ahead of newly appended candidates", () => {
    const order = frozenOrder([
      { id: "new", lockedRank: null, rank: null, reservedAt: new Date("2026-09-15T00:00:00Z") },
      { id: "second", lockedRank: 2, rank: 2, reservedAt: new Date("2026-09-15T02:00:00Z") },
      { id: "first", lockedRank: 1, rank: 1, reservedAt: new Date("2026-09-15T01:00:00Z") },
    ]);
    expect(order).toEqual(["first", "second", "new"]);
  });

  it("keeps Portal-authenticated Premium membership active after graduation dates", () => {
    expect(effectiveMembershipTier({ tier: "PREMIUM", premiumExpiresAt: new Date("2026-09-14T00:00:00Z"), expectedGraduationAt: new Date("2026-09-14T00:00:00Z"), now: new Date("2026-09-15T00:00:00Z") })).toBe("PREMIUM");
    expect(effectiveMembershipTier({ tier: "PREMIUM", premiumExpiresAt: new Date("2026-09-16T00:00:00Z"), now: new Date("2026-09-15T00:00:00Z") })).toBe("PREMIUM");
  });
});
