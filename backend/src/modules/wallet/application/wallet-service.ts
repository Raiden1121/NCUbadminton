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

export interface WalletTopUpBatchInput {
  userIds: string[];
  operatorAdminId: string;
  amount: number;
  reason?: string;
  idempotencyKey: string;
}

export interface WalletTopUpBatchResult {
  userId: string;
  wallet: WalletView;
}

export interface WalletRefundBatchInput {
  userIds: string[];
  operatorAdminId: string;
  amount: number;
  idempotencyKey: string;
}

export type WalletRefundBatchResult = WalletTopUpBatchResult;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertUuid(value: string, code: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new AppError({ statusCode: 400, code, message: "會員識別碼格式不正確。" });
  }
}

export interface WalletApplication {
  getWallet(userId: string, options?: { memberOnly?: boolean }): Promise<WalletView>;
  topUp(input: { userId: string; operatorAdminId: string; amount: number; reason?: string; idempotencyKey: string }): Promise<WalletView>;
  topUpMany?(input: WalletTopUpBatchInput): Promise<WalletTopUpBatchResult[]>;
  refundMany?(input: WalletRefundBatchInput): Promise<WalletRefundBatchResult[]>;
}

export interface WalletStore extends WalletApplication {}

export function createWalletApplication(input: { store: WalletStore }): WalletApplication {
  const application: WalletApplication = {
    getWallet: (userId, options) => input.store.getWallet(userId, options),
    async topUp(value) {
      assertUuid(value.userId, "WALLET_USER_ID_INVALID");
      if (!Number.isInteger(value.amount) || value.amount <= 0) {
        throw new AppError({ statusCode: 400, code: "WALLET_AMOUNT_INVALID", message: "儲值金額必須是正整數。" });
      }
      if (!value.idempotencyKey.trim()) {
        throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      }
      return input.store.topUp(value);
    },
  };
  if (input.store.topUpMany) {
    application.topUpMany = async (value) => {
      if (!Array.isArray(value.userIds) || value.userIds.length < 1 || value.userIds.length > 100 || value.userIds.some((userId) => !UUID_PATTERN.test(userId)) || new Set(value.userIds).size !== value.userIds.length) {
        throw new AppError({ statusCode: 400, code: "WALLET_BATCH_USERS_INVALID", message: "請選擇至少一位且不可重複的會員。" });
      }
      if (!Number.isInteger(value.amount) || value.amount <= 0) {
        throw new AppError({ statusCode: 400, code: "WALLET_AMOUNT_INVALID", message: "儲值金額必須是正整數。" });
      }
      if (!value.idempotencyKey.trim()) {
        throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      }
      return input.store.topUpMany!(value);
    };
  }
  if (input.store.refundMany) {
    application.refundMany = async (value) => {
      if (!Array.isArray(value.userIds) || value.userIds.length < 1 || value.userIds.length > 100 || value.userIds.some((userId) => !UUID_PATTERN.test(userId)) || new Set(value.userIds).size !== value.userIds.length) {
        throw new AppError({ statusCode: 400, code: "WALLET_BATCH_USERS_INVALID", message: "請選擇至少一位且不可重複的會員。" });
      }
      if (!Number.isInteger(value.amount) || value.amount <= 0) {
        throw new AppError({ statusCode: 400, code: "WALLET_AMOUNT_INVALID", message: "退款 Token 數量必須是正整數。" });
      }
      if (!value.idempotencyKey.trim()) {
        throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      }
      return input.store.refundMany!(value);
    };
  }
  return application;
}
