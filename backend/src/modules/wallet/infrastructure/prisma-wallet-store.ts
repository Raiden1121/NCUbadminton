import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import { applyWalletLedgerEntry } from "../domain/ledger.js";
import { isAdminRole } from "../../auth/domain/roles.js";
import type { WalletApplication, WalletView, WalletStore } from "../application/wallet-service.js";

function toView(wallet: {
  balance: number;
  transactions: Array<{ id: string; amount: number; balanceAfter: number; type: string; reason: string | null; createdAt: Date }>;
}): WalletView {
  return { balance: wallet.balance, transactions: wallet.transactions };
}

export class PrismaWalletStore implements WalletStore, WalletApplication {
  constructor(private readonly prisma: PrismaClient) {}

  async getWallet(userId: string): Promise<WalletView> {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      include: { transactions: { orderBy: { createdAt: "desc" }, take: 100 } },
    });
    if (!wallet) throw new AppError({ statusCode: 404, code: "WALLET_NOT_FOUND", message: "找不到會員錢包。" });
    return toView(wallet);
  }

  async topUp(input: { userId: string; operatorAdminId: string; amount: number; reason?: string; idempotencyKey: string }): Promise<WalletView> {
    return this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.operatorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以調整錢包。" });
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.idempotencyKey}, 0))`);
      const existing = await tx.walletTransaction.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { wallet: { select: { userId: true } } },
      });
      if (existing) {
        if (existing.wallet.userId !== input.userId || existing.amount !== input.amount) {
          throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他錢包操作。" });
        }
        return this.getWalletInTransaction(tx, existing.walletId);
      }
      await tx.wallet.upsert({ where: { userId: input.userId }, create: { userId: input.userId, balance: 0 }, update: {} });
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Wallet" WHERE "userId" = CAST(${input.userId} AS uuid) FOR UPDATE`);
      const existingAfterWalletLock = await tx.walletTransaction.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { wallet: { select: { userId: true } } },
      });
      if (existingAfterWalletLock) {
        if (existingAfterWalletLock.wallet.userId !== input.userId || existingAfterWalletLock.amount !== input.amount) {
          throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他錢包操作。" });
        }
        return this.getWalletInTransaction(tx, existingAfterWalletLock.walletId);
      }
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.userId } });
      const balances = applyWalletLedgerEntry({ balance: wallet.balance, amount: input.amount });
      await tx.wallet.update({ where: { id: wallet.id }, data: { balance: balances.balanceAfter } });
      await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          amount: input.amount,
          balanceBefore: balances.balanceBefore,
          balanceAfter: balances.balanceAfter,
          type: "CASH_TOPUP",
          operatorAdminId: input.operatorAdminId,
          idempotencyKey: input.idempotencyKey,
          ...(input.reason ? { reason: input.reason } : {}),
        },
      });
      await tx.cashLedgerEntry.create({
        data: {
          kind: "TOKEN_TOPUP",
          direction: "INCOME",
          amount: input.amount,
          userId: input.userId,
          description: input.reason ?? "會員 Token 現金加值",
          operatorAdminId: input.operatorAdminId,
          idempotencyKey: input.idempotencyKey,
        },
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.operatorAdminId,
          action: "WALLET_TOPUP",
          entityType: "Wallet",
          entityId: wallet.id,
          before: { balance: balances.balanceBefore },
          after: { balance: balances.balanceAfter, amount: input.amount, reason: input.reason ?? null },
        },
      });
      return this.getWalletInTransaction(tx, wallet.id);
    });
  }

  private async getWalletInTransaction(tx: Prisma.TransactionClient, walletId: string): Promise<WalletView> {
    const wallet = await tx.wallet.findUniqueOrThrow({
      where: { id: walletId },
      include: { transactions: { orderBy: { createdAt: "desc" }, take: 100 } },
    });
    return toView(wallet);
  }
}
