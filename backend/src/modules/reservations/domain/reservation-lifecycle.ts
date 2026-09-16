import type { ReservationStatus } from "../application/reservation-service.js";
import { effectiveMembership } from "../../membership/domain/graduation.js";

export const ACTIVE_RESERVATION_STATUSES: readonly ReservationStatus[] = ["CONFIRMED", "WAITLISTED"];

export function isActiveReservation(status: ReservationStatus): boolean {
  return ACTIVE_RESERVATION_STATUSES.includes(status);
}

export function frozenOrder(
  reservations: Array<{ id: string; lockedRank: number | null; rank: number | null; reservedAt: Date }>,
): string[] {
  return [...reservations]
    .sort((left, right) => {
      const leftRank = left.lockedRank ?? left.rank;
      const rightRank = right.lockedRank ?? right.rank;
      if (leftRank !== null && rightRank !== null && leftRank !== rightRank) return leftRank - rightRank;
      if (leftRank !== null && rightRank === null) return -1;
      if (leftRank === null && rightRank !== null) return 1;
      const timeDifference = left.reservedAt.getTime() - right.reservedAt.getTime();
      return timeDifference !== 0 ? timeDifference : left.id.localeCompare(right.id);
    })
    .map((reservation) => reservation.id);
}

export function effectiveMembershipTier(input: {
  tier: "NORMAL" | "PREMIUM";
  premiumExpiresAt: Date | null;
  expectedGraduationAt?: Date | null;
  now: Date;
}): "NORMAL" | "PREMIUM" {
  return effectiveMembership({
    tier: input.tier,
    premiumExpiresAt: input.premiumExpiresAt,
    expectedGraduationAt: input.expectedGraduationAt ?? null,
    now: input.now,
  }).tier;
}
