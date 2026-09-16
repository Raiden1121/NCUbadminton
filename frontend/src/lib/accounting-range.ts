export type AccountingRange = "7d" | "1m" | "1y" | "all";

export function rangeDates(range: AccountingRange, now = new Date()): { from?: string; to?: string } {
  if (range === "all") return {};
  const to = new Date(now);
  const from = new Date(now);
  if (range === "7d") from.setUTCDate(from.getUTCDate() - 7);
  if (range === "1m") from.setUTCMonth(from.getUTCMonth() - 1);
  if (range === "1y") from.setUTCFullYear(from.getUTCFullYear() - 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function accountingRangeLabel(range: AccountingRange): string {
  return ({ "7d": "最近 7 天", "1m": "最近 1 個月", "1y": "最近 1 年", all: "所有期間" } as const)[range];
}
