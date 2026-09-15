import { AppError } from "../../../lib/errors.js";

export interface WalletView {
  balance: number;
  transactions: Array<{
    id: string;
    amount: number;
    balanceAfter: number;
    type: string;
    reason: string | null;
    createdAt: Date;
  }>;
}

export interface WalletApplication {
  getWallet(userId: string): Promise<WalletView>;
  topUp(input: { userId: string; operatorAdminId: string; amount: number; reason?: string; idempotencyKey: string }): Promise<WalletView>;
}

export interface WalletStore extends WalletApplication {}

export function createWalletApplication(input: { store: WalletStore }): WalletApplication {
  return {
    getWallet: (userId) => input.store.getWallet(userId),
    async topUp(value) {
      if (!Number.isInteger(value.amount) || value.amount <= 0) {
        throw new AppError({ statusCode: 400, code: "WALLET_AMOUNT_INVALID", message: "儲值金額必須是正整數。" });
      }
      if (!value.idempotencyKey.trim()) {
        throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      }
      return input.store.topUp(value);
    },
  };
}
