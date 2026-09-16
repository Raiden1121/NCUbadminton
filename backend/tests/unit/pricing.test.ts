import { describe, expect, it } from "vitest";
import {
  calculateCourtSessionCapacity,
  calculateReservationFee,
  assertWholeHourSession,
  COURT_CAPACITY_PER_COURT,
  NORMAL_HOURLY_FEE,
  PREMIUM_HOURLY_FEE,
} from "../../src/modules/reservations/domain/pricing.js";

describe("court session pricing", () => {
  const startsAt = new Date("2026-09-20T10:00:00.000Z");
  const endsAt = new Date("2026-09-20T12:00:00.000Z");

  it("derives capacity from the number of courts", () => {
    expect(COURT_CAPACITY_PER_COURT).toBe(8);
    expect(calculateCourtSessionCapacity(2)).toBe(16);
  });

  it("charges members by tier and duration while exempting admins", () => {
    expect(NORMAL_HOURLY_FEE).toBe(60);
    expect(PREMIUM_HOURLY_FEE).toBe(30);
    expect(calculateReservationFee({ membershipTier: "NORMAL", isAdmin: false, startsAt, endsAt })).toBe(120);
    expect(calculateReservationFee({ membershipTier: "PREMIUM", isAdmin: false, startsAt, endsAt })).toBe(60);
    expect(calculateReservationFee({ membershipTier: "NORMAL", isAdmin: true, startsAt, endsAt })).toBe(0);
  });

  it("rejects session times that are not aligned to whole hours", () => {
    expect(() => assertWholeHourSession({ startsAt, endsAt })).not.toThrow();
    expect(() => assertWholeHourSession({
      startsAt: new Date("2026-09-20T10:30:00.000Z"),
      endsAt,
    })).toThrow("整點");
  });
});
