export const BUSINESS_TIME_ZONE = "Asia/Taipei" as const;
export const VIOLATION_CYCLE_MONTHS = 2 as const;
export const SESSION_TTL_HOURS = 24 as const;
export const OAUTH_STATE_TTL_MINUTES = 10 as const;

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
