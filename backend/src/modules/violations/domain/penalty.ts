import { BUSINESS_TIME_ZONE } from "@ncu-mis-badminton/shared";

export const VIOLATION_CYCLE_MONTHS = 2;
export const NO_SHOW_PENALTY_THRESHOLD = 2;
export const LATE_CANCEL_PENALTY_THRESHOLD = 4;
// Kept for callers that use the generic predicate directly; persisted violations use penaltyThresholdFor.
export const DEFAULT_PENALTY_THRESHOLD = 3;

export type ViolationKind = "NO_SHOW" | "LATE_CANCEL";

type CalendarParts = { year: number; month: number; day: number };

function numericPart(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): number {
  const value = parts.find((part) => part.type === type)?.value;
  if (!value) throw new Error(`Missing calendar part: ${type}`);
  return Number(value);
}

function calendarParts(value: Date, timeZone: string): CalendarParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  return {
    year: numericPart(parts, "year"),
    month: numericPart(parts, "month"),
    day: numericPart(parts, "day"),
  };
}

function zonedMidnightToUtc(input: CalendarParts, timeZone: string): Date {
  const utcGuess = new Date(Date.UTC(input.year, input.month - 1, input.day));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(utcGuess);
  const localAsUtc = Date.UTC(
    numericPart(parts, "year"),
    numericPart(parts, "month") - 1,
    numericPart(parts, "day"),
    numericPart(parts, "hour"),
    numericPart(parts, "minute"),
    numericPart(parts, "second"),
  );
  return new Date(utcGuess.getTime() - (localAsUtc - utcGuess.getTime()));
}

function addMonths(input: Pick<CalendarParts, "year" | "month">, months: number): Pick<CalendarParts, "year" | "month"> {
  const absoluteMonth = input.year * 12 + input.month - 1 + months;
  return {
    year: Math.floor(absoluteMonth / 12),
    month: (absoluteMonth % 12) + 1,
  };
}

export function violationCyclePeriod(now: Date, timeZone: string = BUSINESS_TIME_ZONE): { startAt: Date; endAt: Date } {
  const current = calendarParts(now, timeZone);
  const cycleStart = addMonths(current, -((current.month - 1) % VIOLATION_CYCLE_MONTHS));
  const nextCycle = addMonths(cycleStart, VIOLATION_CYCLE_MONTHS);
  return {
    startAt: zonedMidnightToUtc({ ...cycleStart, day: 1 }, timeZone),
    endAt: zonedMidnightToUtc({ year: nextCycle.year, month: nextCycle.month, day: 1 }, timeZone),
  };
}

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
