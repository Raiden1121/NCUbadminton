import { BUSINESS_TIME_ZONE, violationCyclePeriod } from "@ncu-mis-badminton/shared";

function formatBusinessMonthDay(value: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: BUSINESS_TIME_ZONE,
    month: "numeric",
    day: "numeric",
  }).format(value);
}

export function violationCyclePeriodLabel(now: Date = new Date()): string {
  const period = violationCyclePeriod(now);
  return `${formatBusinessMonthDay(period.startAt)} 至 ${formatBusinessMonthDay(new Date(period.endAt.getTime() - 1))}`;
}
