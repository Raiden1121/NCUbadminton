export const DEFAULT_VIOLATION_WINDOW_DAYS = 60;
export const DEFAULT_PENALTY_DAYS = 14;
export const NO_SHOW_PENALTY_THRESHOLD = 2;
export const LATE_CANCEL_PENALTY_THRESHOLD = 4;
// Kept for callers that use the generic predicate directly; persisted violations use penaltyThresholdFor.
export const DEFAULT_PENALTY_THRESHOLD = 3;

export type ViolationKind = "NO_SHOW" | "LATE_CANCEL";

const DAY_MS = 24 * 60 * 60 * 1000;

export function rollingViolationWindowStart(
  now: Date,
  windowDays = DEFAULT_VIOLATION_WINDOW_DAYS,
): Date {
  if (!Number.isInteger(windowDays) || windowDays <= 0) throw new Error("Violation window must be positive");
  return new Date(now.getTime() - windowDays * DAY_MS);
}

export function countRecentViolations(occurredAt: Date[], now: Date, windowDays = DEFAULT_VIOLATION_WINDOW_DAYS): number {
  const start = rollingViolationWindowStart(now, windowDays).getTime();
  const end = now.getTime();
  return occurredAt.filter((date) => date.getTime() >= start && date.getTime() <= end).length;
}

export function shouldStartPenalty(count: number, threshold = DEFAULT_PENALTY_THRESHOLD): boolean {
  if (!Number.isInteger(count) || count < 0) throw new Error("Violation count must be non-negative");
  if (!Number.isInteger(threshold) || threshold <= 0) throw new Error("Penalty threshold must be positive");
  return count >= threshold;
}

export function penaltyThresholdFor(type: ViolationKind): number {
  return type === "NO_SHOW" ? NO_SHOW_PENALTY_THRESHOLD : LATE_CANCEL_PENALTY_THRESHOLD;
}

export function buildPenaltyPeriod(input: { now: Date; durationDays?: number }): { startAt: Date; endAt: Date } {
  const durationDays = input.durationDays ?? DEFAULT_PENALTY_DAYS;
  if (!Number.isInteger(durationDays) || durationDays <= 0) throw new Error("Penalty duration must be positive");
  return { startAt: input.now, endAt: new Date(input.now.getTime() + durationDays * DAY_MS) };
}

export function isLateCancellation(input: { now: Date; startsAt: Date; cutoffMinutes: number }): boolean {
  if (!Number.isInteger(input.cutoffMinutes) || input.cutoffMinutes < 0) throw new Error("Cancellation cutoff must be non-negative");
  return input.now.getTime() >= input.startsAt.getTime() - input.cutoffMinutes * 60 * 1000;
}

export function isNoShowEligible(input: { now: Date; endsAt: Date; graceMinutes: number }): boolean {
  if (!Number.isInteger(input.graceMinutes) || input.graceMinutes < 0) throw new Error("No-show grace must be non-negative");
  return input.now.getTime() >= input.endsAt.getTime() + input.graceMinutes * 60 * 1000;
}
