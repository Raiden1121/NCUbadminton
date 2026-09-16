import { describe, expect, it } from "vitest";
import { applyWalletLedgerEntry } from "../../src/modules/wallet/domain/ledger.js";
import { createWalletApplication } from "../../src/modules/wallet/application/wallet-service.js";

describe("wallet ledger", () => {
  it("records before and after balances without allowing a negative balance", () => {
    expect(applyWalletLedgerEntry({ balance: 100, amount: 50 })).toEqual({ balanceBefore: 100, balanceAfter: 150 });
    expect(applyWalletLedgerEntry({ balance: 100, amount: -40 })).toEqual({ balanceBefore: 100, balanceAfter: 60 });
    expect(() => applyWalletLedgerEntry({ balance: 10, amount: -11 })).toThrow("negative");
  });

  it("validates and delegates a single atomic batch top-up for multiple members", async () => {
    let received: unknown;
    const application = createWalletApplication({
      store: {
        getWallet: async () => ({ balance: 0, transactions: [] }),
        topUp: async () => ({ balance: 0, transactions: [] }),
        topUpMany: async (input) => {
          received = input;
          return input.userIds.map((userId) => ({ userId, wallet: { balance: input.amount, transactions: [] } }));
        },
      },
    });

    await expect(application.topUpMany?.({
      userIds: ["member-1", "member-2"],
      operatorAdminId: "admin-1",
      amount: 100,
      idempotencyKey: "batch-1",
    })).resolves.toHaveLength(2);
    expect(received).toEqual({ userIds: ["member-1", "member-2"], operatorAdminId: "admin-1", amount: 100, idempotencyKey: "batch-1" });
    await expect(application.topUpMany?.({
      userIds: ["member-1", "member-1"],
      operatorAdminId: "admin-1",
      amount: 100,
      idempotencyKey: "batch-2",
    })).rejects.toMatchObject({ code: "WALLET_BATCH_USERS_INVALID" });
  });
});
