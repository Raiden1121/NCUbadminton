import { BUSINESS_TIME_ZONE, violationCyclePeriod as sharedViolationCyclePeriod } from "@ncu-mis-badminton/shared";

// Keep the backend module exports stable while the shared package owns the rule.
export { VIOLATION_CYCLE_MONTHS } from "@ncu-mis-badminton/shared";

export const NO_SHOW_PENALTY_THRESHOLD = 2;
export const LATE_CANCEL_PENALTY_THRESHOLD = 4;
// Kept for callers that use the generic predicate directly; persisted violations use penaltyThresholdFor.
export const DEFAULT_PENALTY_THRESHOLD = 3;

export type ViolationKind = "NO_SHOW" | "LATE_CANCEL";

export const violationCyclePeriod = sharedViolationCyclePeriod;

export function countViolationsInCurrentCycle(occurredAt: Date[], now: Date, timeZone: string = BUSINESS_TIME_ZONE): number {
  const cycle = violationCyclePeriod(now, timeZone);
  return occurredAt.filter((date) => date >= cycle.startAt && date < cycle.endAt).length;
}

export function shouldStartPenalty(count: number, threshold = DEFAULT_PENALTY_THRESHOLD): boolean {
  if (!Number.isInteger(count) || count < 0) throw new Error("Violation count must be non-negative");
  if (!Number.isInteger(threshold) || threshold <= 0) throw new Error("Penalty threshold must be positive");
  return count >= threshold;
}

export function penaltyThresholdFor(type: ViolationKind): number {
  return type === "NO_SHOW" ? NO_SHOW_PENALTY_THRESHOLD : LATE_CANCEL_PENALTY_THRESHOLD;
}

export function buildPenaltyPeriod(input: { now: Date; timeZone?: string }): { startAt: Date; endAt: Date } {
  const cycle = violationCyclePeriod(input.now, input.timeZone);
  return { startAt: input.now, endAt: new Date(cycle.endAt.getTime() - 1) };
}

export function isLateCancellation(input: { now: Date; startsAt: Date; cutoffMinutes: number }): boolean {
  if (!Number.isInteger(input.cutoffMinutes) || input.cutoffMinutes < 0) throw new Error("Cancellation cutoff must be non-negative");
  return input.now.getTime() >= input.startsAt.getTime() - input.cutoffMinutes * 60 * 1000;
}

export function isNoShowEligible(input: { now: Date; endsAt: Date; graceMinutes: number }): boolean {
  if (!Number.isInteger(input.graceMinutes) || input.graceMinutes < 0) throw new Error("No-show grace must be non-negative");
  return input.now.getTime() >= input.endsAt.getTime() + input.graceMinutes * 60 * 1000;
}
