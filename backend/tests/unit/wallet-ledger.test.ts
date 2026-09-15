import { describe, expect, it } from "vitest";
import { applyWalletLedgerEntry } from "../../src/modules/wallet/domain/ledger.js";

describe("wallet ledger", () => {
  it("records before and after balances without allowing a negative balance", () => {
    expect(applyWalletLedgerEntry({ balance: 100, amount: 50 })).toEqual({ balanceBefore: 100, balanceAfter: 150 });
    expect(applyWalletLedgerEntry({ balance: 100, amount: -40 })).toEqual({ balanceBefore: 100, balanceAfter: 60 });
    expect(() => applyWalletLedgerEntry({ balance: 10, amount: -11 })).toThrow("negative");
  });
});
