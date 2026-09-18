import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { removeVoidedCashEntry } from "../src/lib/admin-cash-accounting.js";

describe("admin cash accounting actions", () => {
  it("removes a voided entry and recalculates the cached totals immediately", () => {
    const summary = {
      income: 200,
      expense: 30,
      balance: 170,
      entries: [
        { id: "income-1", direction: "INCOME" as const, amount: 200 },
        { id: "expense-1", direction: "EXPENSE" as const, amount: 30 },
      ],
    } as never;

    expect(removeVoidedCashEntry(summary, "expense-1")).toMatchObject({ income: 200, expense: 0, balance: 200, entries: [{ id: "income-1" }] });
  });

  it("uses the internal reason dialog instead of a native prompt", () => {
    const source = readFileSync(new URL("../src/pages/AdminDashboardPage.tsx", import.meta.url), "utf8");
    expect(source).not.toContain("window.prompt");
    expect(source).toContain("CashVoidDialog");
  });
});
