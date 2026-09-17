import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import { applyWalletLedgerEntry } from "../domain/ledger.js";
import { isAdminRole } from "../../auth/domain/roles.js";
import type {
  WalletApplication,
  WalletRefundBatchInput,
  WalletRefundBatchResult,
  WalletTopUpBatchInput,
  WalletTopUpBatchResult,
  WalletView,
  WalletStore,
} from "../application/wallet-service.js";

function toView(wallet: {
  balance: number;
  transactions: Array<{ id: string; amount: number; balanceAfter: number; type: string; reason: string | null; createdAt: Date }>;
}): WalletView {
  return { balance: wallet.balance, transactions: wallet.transactions };
}

function batchIdempotencyFilter(idempotencyKey: string) {
  return {
    OR: [
      { idempotencyKey },
      { idempotencyKey: { startsWith: `${idempotencyKey}:` } },
    ],
  };
}

export class PrismaWalletStore implements WalletStore, WalletApplication {
  constructor(private readonly prisma: PrismaClient) {}

  async getWallet(userId: string, options?: { memberOnly?: boolean }): Promise<WalletView> {
    const owner = options?.memberOnly
      ? await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } })
      : null;
    if (options?.memberOnly && !owner) {
      throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到會員帳號。" });
    }
    if (options?.memberOnly && owner?.role !== "MEMBER") {
      throw new AppError({ statusCode: 400, code: "WALLET_MEMBER_REQUIRED", message: "Token 錢包操作只能選擇會員。" });
    }
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      include: { transactions: { orderBy: { createdAt: "desc" }, take: 100 } },
    });
    if (!wallet) {
      const user = owner ?? await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
      if (!user) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到會員帳號。" });
      return { balance: 0, transactions: [] };
    }
    return toView(wallet);
  }

  async topUp(input: { userId: string; operatorAdminId: string; amount: number; reason?: string; idempotencyKey: string }): Promise<WalletView> {
    const [result] = await this.topUpMany({ ...input, userIds: [input.userId] });
    if (!result) throw new Error("Wallet top-up did not return a wallet");
    return result.wallet;
  }

  async topUpMany(input: WalletTopUpBatchInput): Promise<WalletTopUpBatchResult[]> {
    return this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.operatorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以調整錢包。" });
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.idempotencyKey}, 0))`);
      const keyForUser = (userId: string) => input.userIds.length === 1 ? input.idempotencyKey : `${input.idempotencyKey}:${userId}`;
      const existingRows = await tx.walletTransaction.findMany({
        where: batchIdempotencyFilter(input.idempotencyKey),
        include: { wallet: { select: { userId: true } } },
      });
      if (existingRows.length > 0) {
        const complete = existingRows.length === input.userIds.length
          && existingRows.every((row) => row.amount === input.amount && row.type === "CASH_TOPUP" && input.userIds.includes(row.wallet.userId) && row.idempotencyKey === keyForUser(row.wallet.userId));
        if (!complete) throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他錢包操作。" });
        const wallets = new Map(existingRows.map((row) => [row.wallet.userId, row.walletId]));
        const results: WalletTopUpBatchResult[] = [];
        for (const userId of input.userIds) {
          results.push({ userId, wallet: await this.getWalletInTransaction(tx, wallets.get(userId)!) });
        }
        return results;
      }

      const walletIds = new Map<string, string>();
      for (const userId of [...input.userIds].sort()) {
        const owner = await tx.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
        if (!owner) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到會員帳號。" });
        if (owner.role !== "MEMBER") throw new AppError({ statusCode: 400, code: "WALLET_MEMBER_REQUIRED", message: "Token 錢包操作只能選擇會員。" });
        await tx.wallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} });
        await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Wallet" WHERE "userId" = CAST(${userId} AS uuid) FOR UPDATE`);
        const existingAfterWalletLock = await tx.walletTransaction.findUnique({
          where: { idempotencyKey: keyForUser(userId) },
          include: { wallet: { select: { userId: true } } },
        });
        if (existingAfterWalletLock) throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他錢包操作。" });
        const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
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
            idempotencyKey: keyForUser(userId),
            ...(input.reason ? { reason: input.reason } : {}),
          },
        });
        await tx.cashLedgerEntry.create({
          data: {
            kind: "TOKEN_TOPUP",
            direction: "INCOME",
            amount: input.amount,
            userId,
            description: input.reason ?? "會員 Token 現金加值",
            operatorAdminId: input.operatorAdminId,
            idempotencyKey: keyForUser(userId),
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
        walletIds.set(userId, wallet.id);
      }
      const results: WalletTopUpBatchResult[] = [];
      for (const userId of input.userIds) {
        results.push({ userId, wallet: await this.getWalletInTransaction(tx, walletIds.get(userId)!) });
      }
      return results;
    });
  }

  async refundMany(input: WalletRefundBatchInput): Promise<WalletRefundBatchResult[]> {
    return this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.operatorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) {
        throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以調整錢包。" });
      }

      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.idempotencyKey}, 0))`);
      const keyForUser = (userId: string) => input.userIds.length === 1 ? input.idempotencyKey : `${input.idempotencyKey}:${userId}`;
      const existingRows = await tx.walletTransaction.findMany({
        where: batchIdempotencyFilter(input.idempotencyKey),
        include: { wallet: { select: { userId: true } } },
      });
      if (existingRows.length > 0) {
        const complete = existingRows.length === input.userIds.length
          && existingRows.every((row) => row.amount === -input.amount && row.type === "REFUND" && input.userIds.includes(row.wallet.userId) && row.idempotencyKey === keyForUser(row.wallet.userId));
        if (!complete) {
          throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他錢包操作。" });
        }
        const wallets = new Map(existingRows.map((row) => [row.wallet.userId, row.walletId]));
        const results: WalletRefundBatchResult[] = [];
        for (const userId of input.userIds) {
          results.push({ userId, wallet: await this.getWalletInTransaction(tx, wallets.get(userId)!) });
        }
        return results;
      }

      const walletIds = new Map<string, string>();
      for (const userId of [...input.userIds].sort()) {
        const owner = await tx.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
        if (!owner) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到會員帳號。" });
        if (owner.role !== "MEMBER") throw new AppError({ statusCode: 400, code: "WALLET_MEMBER_REQUIRED", message: "Token 錢包操作只能選擇會員。" });
        await tx.wallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} });
        await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Wallet" WHERE "userId" = CAST(${userId} AS uuid) FOR UPDATE`);
        const existingAfterWalletLock = await tx.walletTransaction.findUnique({
          where: { idempotencyKey: keyForUser(userId) },
          include: { wallet: { select: { userId: true } } },
        });
        if (existingAfterWalletLock) {
          throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他錢包操作。" });
        }
        const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
        if (wallet.balance < input.amount) {
          throw new AppError({ statusCode: 409, code: "WALLET_REFUND_INSUFFICIENT_BALANCE", message: "會員目前 Token 餘額不足，無法退款。" });
        }
        const balances = applyWalletLedgerEntry({ balance: wallet.balance, amount: -input.amount });
        await tx.wallet.update({ where: { id: wallet.id }, data: { balance: balances.balanceAfter } });
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            amount: -input.amount,
            balanceBefore: balances.balanceBefore,
            balanceAfter: balances.balanceAfter,
            type: "REFUND",
            operatorAdminId: input.operatorAdminId,
            reason: "會員 Token 退款",
            idempotencyKey: keyForUser(userId),
          },
        });
        await tx.cashLedgerEntry.create({
          data: {
            kind: "TOKEN_REFUND",
            direction: "EXPENSE",
            amount: input.amount,
            userId,
            description: "會員 Token 退款",
            operatorAdminId: input.operatorAdminId,
            idempotencyKey: keyForUser(userId),
          },
        });
        await tx.auditLog.create({
          data: {
            actorAdminId: input.operatorAdminId,
            action: "WALLET_REFUND",
            entityType: "Wallet",
            entityId: wallet.id,
            before: { balance: balances.balanceBefore, amount: input.amount },
            after: { balance: balances.balanceAfter, amount: input.amount },
          },
        });
        walletIds.set(userId, wallet.id);
      }

      const results: WalletRefundBatchResult[] = [];
      for (const userId of input.userIds) {
        results.push({ userId, wallet: await this.getWalletInTransaction(tx, walletIds.get(userId)!) });
      }
      return results;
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
