import type { ReservationStatus } from "../application/reservation-service.js";
import { effectiveMembership } from "../../membership/domain/graduation.js";

export const ACTIVE_RESERVATION_STATUSES: readonly ReservationStatus[] = ["CONFIRMED", "WAITLISTED"];

export function isActiveReservation(status: ReservationStatus): boolean {
  return ACTIVE_RESERVATION_STATUSES.includes(status);
}

export function reservationStatusNotification(input: {
  previousStatus: ReservationStatus;
  nextStatus: ReservationStatus;
  isExistingReservation: boolean;
}): { title: string; body: string } | null {
  if (!input.isExistingReservation || input.previousStatus === input.nextStatus) return null;
  if (input.previousStatus === "WAITLISTED" && input.nextStatus === "CONFIRMED") {
    return { title: "候補已遞補", body: "你的羽球場預約已從候補名單遞補為已確認。" };
  }
  if (input.previousStatus === "CONFIRMED" && input.nextStatus === "WAITLISTED") {
    return { title: "已成為候補", body: "你的羽球場預約已改為候補。" };
  }
  return null;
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
  role?: "MEMBER" | "ADMIN" | "SUPER_ADMIN" | undefined;
  tier: "NORMAL" | "PREMIUM";
  premiumExpiresAt: Date | null;
  expectedGraduationAt?: Date | null;
  now: Date;
}): "NORMAL" | "PREMIUM" {
  return effectiveMembership({
    role: input.role,
    tier: input.tier,
    premiumExpiresAt: input.premiumExpiresAt,
    expectedGraduationAt: input.expectedGraduationAt ?? null,
    now: input.now,
  }).tier;
}
