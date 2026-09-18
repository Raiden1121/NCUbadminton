import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import { isAdminRole } from "../../auth/domain/roles.js";
import type {
  AccountingStore,
  CashLedgerEntryView,
  CashSummaryView,
  PersistCashEntryInput,
} from "../application/accounting-service.js";

type CashLedgerRow = {
  id: string;
  kind: CashLedgerEntryView["kind"];
  direction: CashLedgerEntryView["direction"];
  amount: number;
  userId: string | null;
  user?: {
    displayName: string | null;
    portalIdentity: { chineseName: string | null } | null;
  } | null;
  description: string | null;
  occurredAt: Date;
  operatorAdminId: string;
  status: "ACTIVE" | "VOIDED";
  voidedAt: Date | null;
  voidedById: string | null;
  voidReason: string | null;
  replacementOfId: string | null;
};

const cashLedgerMemberInclude = {
  user: { select: { displayName: true, portalIdentity: { select: { chineseName: true } } } },
} as const;

function toView(row: CashLedgerRow): CashLedgerEntryView {
  const { user, ...entry } = row;
  return {
    ...entry,
    userName: user?.portalIdentity?.chineseName || user?.displayName || null,
  };
}

type Transaction = Prisma.TransactionClient;

function walletDeltaForCashEntry(kind: CashLedgerEntryView["kind"], amount: number): number {
  if (kind === "TOKEN_TOPUP") return -amount;
  if (kind === "TOKEN_REFUND") return amount;
  return 0;
}

async function applyWalletDelta(input: {
  tx: Transaction;
  userId: string;
  amount: number;
  operatorAdminId: string;
  reason: string;
  idempotencyKey: string;
}): Promise<void> {
  await input.tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Wallet" WHERE "userId" = CAST(${input.userId} AS uuid) FOR UPDATE`);
  const wallet = await input.tx.wallet.findUnique({ where: { userId: input.userId } });
  if (!wallet) throw new AppError({ statusCode: 404, code: "WALLET_NOT_FOUND", message: "找不到會員錢包。" });
  const nextBalance = wallet.balance + input.amount;
  if (nextBalance < 0) throw new AppError({ statusCode: 409, code: "WALLET_CORRECTION_INSUFFICIENT_BALANCE", message: "會員目前 Token 餘額不足，不能完成這筆錢包調整。" });
  await input.tx.wallet.update({ where: { id: wallet.id }, data: { balance: nextBalance } });
  await input.tx.walletTransaction.create({
    data: {
      walletId: wallet.id,
      amount: input.amount,
      balanceBefore: wallet.balance,
      balanceAfter: nextBalance,
      type: "ADMIN_ADJUSTMENT",
      operatorAdminId: input.operatorAdminId,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    },
  });
}

export class PrismaAccountingStore implements AccountingStore {
  constructor(private readonly prisma: PrismaClient) {}

  async recordCashEntry(input: PersistCashEntryInput): Promise<CashLedgerEntryView> {
    return this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.operatorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) {
        throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以記錄現金帳。" });
      }
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.idempotencyKey}, 0))`);
      const existing = await tx.cashLedgerEntry.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: cashLedgerMemberInclude });
      if (existing) {
        if (existing.kind !== input.kind || existing.amount !== input.amount || existing.userId !== (input.userId ?? null)) {
          throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他現金帳操作。" });
        }
        return toView(existing);
      }

      const row = await tx.cashLedgerEntry.create({
        data: {
          kind: input.kind,
          direction: input.direction,
          amount: input.amount,
          userId: input.userId ?? null,
          description: input.description ?? null,
          occurredAt: input.occurredAt ?? new Date(),
          operatorAdminId: input.operatorAdminId,
          idempotencyKey: input.idempotencyKey,
        },
        include: cashLedgerMemberInclude,
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.operatorAdminId,
          action: "CASH_LEDGER_CREATE",
          entityType: "CashLedgerEntry",
          entityId: row.id,
          after: {
            kind: row.kind,
            direction: row.direction,
            amount: row.amount,
            userId: row.userId,
            description: row.description,
            occurredAt: row.occurredAt.toISOString(),
          },
        },
      });
      return toView(row);
    });
  }

  async getByIdempotencyKey(idempotencyKey: string): Promise<CashLedgerEntryView | null> {
    const row = await this.prisma.cashLedgerEntry.findUnique({ where: { idempotencyKey }, include: cashLedgerMemberInclude });
    return row ? toView(row) : null;
  }

  async getSummary(input: { from: Date; to: Date }): Promise<CashSummaryView> {
    const rows = await this.prisma.cashLedgerEntry.findMany({
      where: { status: "ACTIVE", occurredAt: { gte: input.from, lt: input.to } },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      include: cashLedgerMemberInclude,
    });
    const entries = rows.map(toView);
    const income = entries.filter((entry) => entry.direction === "INCOME").reduce((sum, entry) => sum + entry.amount, 0);
    const expense = entries.filter((entry) => entry.direction === "EXPENSE").reduce((sum, entry) => sum + entry.amount, 0);
    return { income, expense, balance: income - expense, entries };
  }

  async voidEntry(input: { entryId: string; actorAdminId: string; reason: string }): Promise<CashLedgerEntryView> {
    return this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.actorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以作廢現金帳。" });
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "CashLedgerEntry" WHERE "id" = CAST(${input.entryId} AS uuid) FOR UPDATE`);
      const existing = await tx.cashLedgerEntry.findUnique({ where: { id: input.entryId }, include: cashLedgerMemberInclude });
      if (!existing) throw new AppError({ statusCode: 404, code: "CASH_ENTRY_NOT_FOUND", message: "找不到現金帳。" });
      if (existing.status === "VOIDED") return toView(existing);

      const walletDelta = existing.userId ? walletDeltaForCashEntry(existing.kind, existing.amount) : 0;
      if (walletDelta !== 0 && existing.userId) {
        await applyWalletDelta({
          tx,
          userId: existing.userId,
          amount: walletDelta,
          operatorAdminId: input.actorAdminId,
          reason: (existing.kind === "TOKEN_REFUND" ? "作廢 Token 退款：" : "作廢 Token 加值：") + input.reason,
          idempotencyKey: `cash-void:${existing.id}`,
        });
      }
      const now = new Date();
      const updated = await tx.cashLedgerEntry.update({ where: { id: existing.id }, data: { status: "VOIDED", voidedAt: now, voidedById: input.actorAdminId, voidReason: input.reason }, include: cashLedgerMemberInclude });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "CASH_LEDGER_VOID",
          entityType: "CashLedgerEntry",
          entityId: existing.id,
          before: { status: existing.status, amount: existing.amount, kind: existing.kind },
          after: { status: updated.status, voidReason: input.reason },
        },
      });
      return toView(updated);
    });
  }

  async correctEntry(input: {
    entryId: string;
    actorAdminId: string;
    reason: string;
    replacement: PersistCashEntryInput;
  }): Promise<CashLedgerEntryView> {
    return this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.actorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以更正現金帳。" });
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "CashLedgerEntry" WHERE "id" = CAST(${input.entryId} AS uuid) FOR UPDATE`);
      const existing = await tx.cashLedgerEntry.findUnique({ where: { id: input.entryId }, include: cashLedgerMemberInclude });
      if (!existing) throw new AppError({ statusCode: 404, code: "CASH_ENTRY_NOT_FOUND", message: "找不到現金帳。" });
      const duplicate = await tx.cashLedgerEntry.findUnique({ where: { idempotencyKey: input.replacement.idempotencyKey }, include: cashLedgerMemberInclude });
      if (duplicate) {
        if (duplicate.replacementOfId !== existing.id || duplicate.kind !== input.replacement.kind || duplicate.amount !== input.replacement.amount) {
          throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "更正帳務的冪等識別碼已用於其他操作。" });
        }
        return toView(duplicate);
      }
      if (existing.status === "VOIDED") throw new AppError({ statusCode: 409, code: "CASH_ENTRY_ALREADY_VOIDED", message: "這筆現金帳已經作廢，不能再次更正。" });

      const existingWalletDelta = existing.userId ? walletDeltaForCashEntry(existing.kind, existing.amount) : 0;
      if (existingWalletDelta !== 0 && existing.userId) {
        await applyWalletDelta({
          tx,
          userId: existing.userId,
          amount: existingWalletDelta,
          operatorAdminId: input.actorAdminId,
          reason: (existing.kind === "TOKEN_REFUND" ? "更正 Token 退款：" : "更正 Token 加值：") + input.reason,
          idempotencyKey: `cash-correction-reverse:${existing.id}:${input.replacement.idempotencyKey}`,
        });
      }
      if (input.replacement.kind === "TOKEN_TOPUP" && input.replacement.userId) {
        await applyWalletDelta({
          tx,
          userId: input.replacement.userId,
          amount: input.replacement.amount,
          operatorAdminId: input.actorAdminId,
          reason: input.replacement.description ?? `更正現金帳：${input.reason}`,
          idempotencyKey: input.replacement.idempotencyKey,
        });
      }

      const now = new Date();
      const voided = await tx.cashLedgerEntry.update({ where: { id: existing.id }, data: { status: "VOIDED", voidedAt: now, voidedById: input.actorAdminId, voidReason: input.reason } });
      const replacement = await tx.cashLedgerEntry.create({
        data: {
          kind: input.replacement.kind,
          direction: input.replacement.direction,
          amount: input.replacement.amount,
          userId: input.replacement.userId ?? null,
          description: input.replacement.description ?? null,
          occurredAt: input.replacement.occurredAt ?? now,
          operatorAdminId: input.actorAdminId,
          idempotencyKey: input.replacement.idempotencyKey,
          replacementOfId: existing.id,
        },
        include: cashLedgerMemberInclude,
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "CASH_LEDGER_CORRECT",
          entityType: "CashLedgerEntry",
          entityId: existing.id,
          before: { status: existing.status, amount: existing.amount, kind: existing.kind },
          after: { status: voided.status, replacementId: replacement.id, reason: input.reason },
        },
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "CASH_LEDGER_CREATE_CORRECTION",
          entityType: "CashLedgerEntry",
          entityId: replacement.id,
          after: { replacementOfId: existing.id, amount: replacement.amount, kind: replacement.kind },
        },
      });
      return toView(replacement);
    });
  }
}
