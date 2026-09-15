export type MembershipTier = "NORMAL" | "PREMIUM";
export type ReservationRankStatus = "CONFIRMED" | "WAITLISTED";

export interface ReservationCandidate {
  id: string;
  membershipTier: MembershipTier;
  hasActivePenalty: boolean;
  isAdmin: boolean;
  reservedAt: Date;
}

export interface RankingOptions {
  capacity: number;
  isLocked: boolean;
  existingOrder?: string[];
}

export interface RankedReservation extends ReservationCandidate {
  rank: number;
  status: ReservationRankStatus;
  waitlistPosition: number | null;
}

function compareBeforeLock(left: ReservationCandidate, right: ReservationCandidate): number {
  const priority = (candidate: ReservationCandidate): number => {
    if (candidate.isAdmin) return 0;
    if (candidate.membershipTier === "PREMIUM" && !candidate.hasActivePenalty) return 1;
    if (candidate.membershipTier === "PREMIUM") return 2;
    if (!candidate.hasActivePenalty) return 3;
    return 4;
  };

  const priorityDifference = priority(left) - priority(right);
  if (priorityDifference !== 0) return priorityDifference;

  const timeDifference = left.reservedAt.getTime() - right.reservedAt.getTime();
  return timeDifference !== 0 ? timeDifference : left.id.localeCompare(right.id);
}

function compareByOrder(order: Map<string, number>, left: ReservationCandidate, right: ReservationCandidate): number {
  const leftPosition = order.get(left.id);
  const rightPosition = order.get(right.id);
  if (leftPosition !== undefined && rightPosition !== undefined) return leftPosition - rightPosition;
  if (leftPosition !== undefined) return -1;
  if (rightPosition !== undefined) return 1;
  const timeDifference = left.reservedAt.getTime() - right.reservedAt.getTime();
  return timeDifference !== 0 ? timeDifference : left.id.localeCompare(right.id);
}

export function rankReservationCandidates(
  candidates: ReservationCandidate[],
  options: RankingOptions,
): RankedReservation[] {
  if (!Number.isInteger(options.capacity) || options.capacity < 0) {
    throw new Error("Ranking capacity must be a non-negative integer");
  }

  const order = new Map((options.existingOrder ?? []).map((id, index) => [id, index]));
  const sorted = [...candidates].sort((left, right) =>
    options.isLocked ? compareByOrder(order, left, right) : compareBeforeLock(left, right),
  );

  return sorted.map((candidate, index) => {
    const confirmed = index < options.capacity;
    return {
      ...candidate,
      rank: index + 1,
      status: confirmed ? "CONFIRMED" : "WAITLISTED",
      waitlistPosition: confirmed ? null : index - options.capacity + 1,
    };
  });
}

