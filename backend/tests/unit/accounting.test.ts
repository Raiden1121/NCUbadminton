import { describe, expect, it } from "vitest";
import { accountingRangeFromShortcut, createAccountingApplication } from "../../src/modules/accounting/application/accounting-service.js";
import { directionForCashLedgerKind, isCashLedgerKind } from "../../src/modules/accounting/domain/accounting.js";

describe("cash accounting", () => {
  it("calculates stable rolling ranges for the admin shortcuts", () => {
    const now = new Date("2026-09-16T12:00:00.000Z");
    expect(accountingRangeFromShortcut("7d", now)).toEqual({ from: new Date("2026-09-09T12:00:00.000Z"), to: now });
    expect(accountingRangeFromShortcut("1m", now)).toEqual({ from: new Date("2026-08-16T12:00:00.000Z"), to: now });
    expect(accountingRangeFromShortcut("1y", now)).toEqual({ from: new Date("2025-09-16T12:00:00.000Z"), to: now });
  });

  it("derives cash direction from the ledger kind", () => {
    expect(directionForCashLedgerKind("TOKEN_TOPUP")).toBe("INCOME");
    expect(isCashLedgerKind("TOKEN_REFUND")).toBe(true);
    expect(directionForCashLedgerKind("TOKEN_REFUND" as never)).toBe("EXPENSE");
    expect(directionForCashLedgerKind("OTHER_INCOME")).toBe("INCOME");
    expect(directionForCashLedgerKind("BALL_PURCHASE")).toBe("EXPENSE");
    expect(directionForCashLedgerKind("COURT_RENTAL")).toBe("EXPENSE");
    expect(directionForCashLedgerKind("OTHER_EXPENSE")).toBe("EXPENSE");
  });

  it("validates positive cash entries before persistence", async () => {
    const recordCashEntry = async () => ({
      id: "entry-1",
      kind: "BALL_PURCHASE" as const,
      direction: "EXPENSE" as const,
      amount: 100,
      userId: null,
      userName: null,
      description: "買球",
      occurredAt: new Date("2026-09-16T00:00:00.000Z"),
      operatorAdminId: "admin-1",
      status: "ACTIVE" as const,
      voidedAt: null,
      voidedById: null,
      voidReason: null,
      replacementOfId: null,
    });
    const service = createAccountingApplication({
      store: {
        recordCashEntry,
        getSummary: async () => ({ income: 0, expense: 0, balance: 0, entries: [] }),
        getByIdempotencyKey: async () => null,
      },
    });

    await expect(service.recordCashEntry({
      kind: "BALL_PURCHASE",
      amount: 0,
      operatorAdminId: "admin-1",
      idempotencyKey: "cash-1",
    })).rejects.toMatchObject({ code: "CASH_AMOUNT_INVALID" });
    await expect(service.recordCashEntry({
      kind: "BALL_PURCHASE",
      amount: 100,
      operatorAdminId: "admin-1",
      idempotencyKey: "cash-1",
    })).resolves.toMatchObject({ direction: "EXPENSE", amount: 100 });
  });

  it("requires a member target for a Token top-up", async () => {
    const service = createAccountingApplication({
      store: {
        recordCashEntry: async () => { throw new Error("should not persist"); },
        getSummary: async () => ({ income: 0, expense: 0, balance: 0, entries: [] }),
        getByIdempotencyKey: async () => null,
      },
    });

    await expect(service.recordCashEntry({
      kind: "TOKEN_TOPUP",
      amount: 100,
      operatorAdminId: "admin-1",
      idempotencyKey: "cash-2",
    })).rejects.toMatchObject({ code: "CASH_MEMBER_REQUIRED" });
  });

  it("returns an existing Token top-up for an idempotent retry", async () => {
    const existing = {
      id: "entry-1",
      kind: "TOKEN_TOPUP" as const,
      direction: "INCOME" as const,
      amount: 100,
      userId: "member-1",
      userName: "會員一",
      description: "現金加值",
      occurredAt: new Date("2026-09-16T00:00:00.000Z"),
      operatorAdminId: "admin-1",
      status: "ACTIVE" as const,
      voidedAt: null,
      voidedById: null,
      voidReason: null,
      replacementOfId: null,
    };
    let topUpCalls = 0;
    const service = createAccountingApplication({
      store: {
        recordCashEntry: async () => { throw new Error("should not persist"); },
        getSummary: async () => ({ income: 0, expense: 0, balance: 0, entries: [] }),
        getByIdempotencyKey: async () => existing,
      },
      tokenTopUp: async () => {
        topUpCalls += 1;
        return existing;
      },
    });

    await expect(service.recordCashEntry({
      kind: "TOKEN_TOPUP",
      amount: 100,
      userId: "member-1",
      operatorAdminId: "admin-1",
      idempotencyKey: "cash-retry",
    })).resolves.toEqual(existing);
    expect(topUpCalls).toBe(0);
  });

  it("does not allow a generic accounting call to create an unpaired Token refund", async () => {
    const service = createAccountingApplication({
      store: {
        recordCashEntry: async () => { throw new Error("should not persist"); },
        getSummary: async () => ({ income: 0, expense: 0, balance: 0, entries: [] }),
        getByIdempotencyKey: async () => null,
      },
    });

    await expect(service.recordCashEntry({
      kind: "TOKEN_REFUND",
      amount: 30,
      userId: "member-1",
      operatorAdminId: "admin-1",
      idempotencyKey: "refund-generic-1",
    })).rejects.toMatchObject({ code: "CASH_KIND_MANAGED" });
  });

  it("does not allow a generic correction to create an unpaired Token refund", async () => {
    const service = createAccountingApplication({
      store: {
        recordCashEntry: async () => { throw new Error("should not persist"); },
        getSummary: async () => ({ income: 0, expense: 0, balance: 0, entries: [] }),
        getByIdempotencyKey: async () => null,
        correctEntry: async () => { throw new Error("should not persist"); },
      },
    });

    await expect(service.correctEntry?.({
      entryId: "entry-1",
      actorAdminId: "admin-1",
      reason: "修正",
      replacement: {
        kind: "TOKEN_REFUND",
        amount: 30,
        userId: "member-1",
        operatorAdminId: "admin-1",
        idempotencyKey: "refund-correction-1",
      },
    })).rejects.toMatchObject({ code: "CASH_KIND_MANAGED" });
  });
});
