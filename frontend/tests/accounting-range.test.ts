import { describe, expect, it } from "vitest";
import { accountingRangeLabel, rangeDates, type AccountingRange } from "../src/lib/accounting-range.js";

describe("admin accounting ranges", () => {
  it("leaves the all-time range unbounded", () => {
    expect(rangeDates("all", new Date("2026-09-16T12:00:00.000Z"))).toEqual({});
  });

  it("labels all supported ledger periods", () => {
    const ranges: AccountingRange[] = ["7d", "1m", "1y", "all"];
    expect(ranges.map(accountingRangeLabel)).toEqual(["最近 7 天", "最近 1 個月", "最近 1 年", "所有期間"]);
  });
});
