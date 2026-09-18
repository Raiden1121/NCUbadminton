import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaAccountingStore } from "../../src/modules/accounting/infrastructure/prisma-accounting-store.js";

describe("Prisma accounting store", () => {
  it("includes the member name in cash ledger views", async () => {
    const findMany = vi.fn(async () => [{
      id: "entry-1",
      kind: "TOKEN_TOPUP" as const,
      direction: "INCOME" as const,
      amount: 100,
      userId: "member-1",
      description: "會員 Token 現金加值",
      occurredAt: new Date("2026-09-18T01:00:00.000Z"),
      operatorAdminId: "admin-1",
      status: "ACTIVE" as const,
      voidedAt: null,
      voidedById: null,
      voidReason: null,
      replacementOfId: null,
      user: { displayName: "Portal fallback", portalIdentity: { chineseName: "陳俊岳" } },
    }]);
    const prisma = { cashLedgerEntry: { findMany } } as unknown as PrismaClient;

    const summary = await new PrismaAccountingStore(prisma).getSummary({ from: new Date("2026-09-01T00:00:00.000Z"), to: new Date("2026-09-19T00:00:00.000Z") });

    expect(summary.entries[0]).toMatchObject({ userId: "member-1", userName: "陳俊岳" });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ include: expect.objectContaining({ user: expect.any(Object) }) }));
  });
});
