import { describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { applyWalletLedgerEntry } from "../../src/modules/wallet/domain/ledger.js";
import { createWalletApplication } from "../../src/modules/wallet/application/wallet-service.js";
import { PrismaWalletStore } from "../../src/modules/wallet/infrastructure/prisma-wallet-store.js";

describe("wallet ledger", () => {
  const memberUuid1 = "00000000-0000-4000-8000-000000000001";
  const memberUuid2 = "00000000-0000-4000-8000-000000000002";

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
      userIds: [memberUuid1, memberUuid2],
      operatorAdminId: "admin-1",
      amount: 100,
      idempotencyKey: "batch-1",
    })).resolves.toHaveLength(2);
    expect(received).toEqual({ userIds: [memberUuid1, memberUuid2], operatorAdminId: "admin-1", amount: 100, idempotencyKey: "batch-1" });
    await expect(application.topUpMany?.({
      userIds: [memberUuid1, memberUuid1],
      operatorAdminId: "admin-1",
      amount: 100,
      idempotencyKey: "batch-2",
    })).rejects.toMatchObject({ code: "WALLET_BATCH_USERS_INVALID" });
  });

  it("validates and delegates an atomic batch refund for multiple members", async () => {
    let received: unknown;
    const store = {
      getWallet: async () => ({ balance: 0, transactions: [] }),
      topUp: async () => ({ balance: 0, transactions: [] }),
      topUpMany: async () => [],
      refundMany: async (input: { userIds: string[]; operatorAdminId: string; amount: number; idempotencyKey: string }) => {
        received = input;
        return input.userIds.map((userId) => ({ userId, wallet: { balance: 0, transactions: [] } }));
      },
    };
    const application = createWalletApplication({ store });
    const refundMany = (application as typeof application & { refundMany?: typeof store.refundMany }).refundMany;

    if (!refundMany) throw new Error("Wallet refund batch application is not available");
    await expect(refundMany({
      userIds: [memberUuid1, memberUuid2],
      operatorAdminId: "admin-1",
      amount: 30,
      idempotencyKey: "refund-batch-1",
    })).resolves.toHaveLength(2);
    expect(received).toEqual({ userIds: [memberUuid1, memberUuid2], operatorAdminId: "admin-1", amount: 30, idempotencyKey: "refund-batch-1" });
    await expect(refundMany({
      userIds: [memberUuid1, memberUuid1],
      operatorAdminId: "admin-1",
      amount: 30,
      idempotencyKey: "refund-batch-2",
    })).rejects.toMatchObject({ code: "WALLET_BATCH_USERS_INVALID" });
  });

  it("treats an existing member without a wallet row as a zero balance", async () => {
    const prisma = {
      wallet: { findUnique: async () => null },
      user: { findUnique: async () => ({ id: "member-1" }) },
    } as unknown as PrismaClient;
    await expect(new PrismaWalletStore(prisma).getWallet("member-1")).resolves.toEqual({ balance: 0, transactions: [] });
  });

  it("rejects an admin when a member-only wallet balance is requested", async () => {
    const prisma = {
      user: { findUnique: async () => ({ id: "admin-1", role: "ADMIN" }) },
      wallet: { findUnique: async () => null },
    } as unknown as PrismaClient;
    await expect(new PrismaWalletStore(prisma).getWallet("admin-1", { memberOnly: true })).rejects.toMatchObject({ code: "WALLET_MEMBER_REQUIRED" });
  });
});
