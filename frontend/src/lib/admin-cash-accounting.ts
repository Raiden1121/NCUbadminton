import type { CashSummary } from "@ncu-mis-badminton/api-contract";

export function removeVoidedCashEntry(summary: CashSummary, entryId: string): CashSummary {
  const removed = summary.entries.find((entry) => entry.id === entryId);
  if (!removed) return summary;

  const entries = summary.entries.filter((entry) => entry.id !== entryId);
  const income = summary.income - (removed.direction === "INCOME" ? removed.amount : 0);
  const expense = summary.expense - (removed.direction === "EXPENSE" ? removed.amount : 0);
  return { ...summary, income, expense, balance: income - expense, entries };
}
