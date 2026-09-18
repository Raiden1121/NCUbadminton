const BUSINESS_TIME_ZONE = "Asia/Taipei";
const VIOLATION_CYCLE_MONTHS = 2;

function currentBusinessMonth(now: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "numeric",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  if (!Number.isInteger(year) || !Number.isInteger(month)) throw new Error("Unable to determine business calendar month");
  return { year, month };
}

export function violationCyclePeriodLabel(now: Date = new Date()): string {
  const current = currentBusinessMonth(now);
  const startMonth = current.month - ((current.month - 1) % VIOLATION_CYCLE_MONTHS);
  const endDate = new Date(Date.UTC(current.year, startMonth - 1 + VIOLATION_CYCLE_MONTHS, 0));
  return `${startMonth}/1 至 ${endDate.getUTCMonth() + 1}/${endDate.getUTCDate()}`;
}
