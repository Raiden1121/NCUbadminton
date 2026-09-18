import { AppError } from "../../../lib/errors.js";
import {
  directionForCashLedgerKind,
  isCashLedgerKind,
  type CashLedgerDirection,
  type CashLedgerKind,
} from "../domain/accounting.js";

export interface CashLedgerEntryView {
  id: string;
  kind: CashLedgerKind;
  direction: CashLedgerDirection;
  amount: number;
  userId: string | null;
  userName: string | null;
  description: string | null;
  occurredAt: Date;
  operatorAdminId: string;
  status: "ACTIVE" | "VOIDED";
  voidedAt: Date | null;
  voidedById: string | null;
  voidReason: string | null;
  replacementOfId: string | null;
}

export interface CashSummaryView {
  income: number;
  expense: number;
  balance: number;
  entries: CashLedgerEntryView[];
}

export interface RecordCashEntryInput {
  kind: CashLedgerKind;
  amount: number;
  userId?: string;
  description?: string;
  occurredAt?: Date;
  operatorAdminId: string;
  idempotencyKey: string;
}

export type AccountingRangeShortcut = "7d" | "1m" | "1y";

export function accountingRangeFromShortcut(shortcut: AccountingRangeShortcut, now = new Date()): { from: Date; to: Date } {
  const from = new Date(now);
  if (shortcut === "7d") from.setUTCDate(from.getUTCDate() - 7);
  if (shortcut === "1m") from.setUTCMonth(from.getUTCMonth() - 1);
  if (shortcut === "1y") from.setUTCFullYear(from.getUTCFullYear() - 1);
  return { from, to: new Date(now) };
}

export type PersistCashEntryInput = RecordCashEntryInput & { direction: CashLedgerDirection };

export interface AccountingStore {
  recordCashEntry(input: PersistCashEntryInput): Promise<CashLedgerEntryView>;
  getByIdempotencyKey(idempotencyKey: string): Promise<CashLedgerEntryView | null>;
  getSummary(input: { from: Date; to: Date }): Promise<CashSummaryView>;
  voidEntry?(input: { entryId: string; actorAdminId: string; reason: string }): Promise<CashLedgerEntryView>;
  correctEntry?(input: {
    entryId: string;
    actorAdminId: string;
    reason: string;
    replacement: PersistCashEntryInput;
  }): Promise<CashLedgerEntryView>;
}

export interface AccountingApplication {
  recordCashEntry(input: RecordCashEntryInput): Promise<CashLedgerEntryView>;
  getSummary(input: { from: Date; to: Date }): Promise<CashSummaryView>;
  voidEntry?(input: { entryId: string; actorAdminId: string; reason: string }): Promise<CashLedgerEntryView>;
  correctEntry?(input: {
    entryId: string;
    actorAdminId: string;
    reason: string;
    replacement: RecordCashEntryInput;
  }): Promise<CashLedgerEntryView>;
}

type TokenTopUp = (input: RecordCashEntryInput & { userId: string }) => Promise<CashLedgerEntryView>;

export function createAccountingApplication(input: { store: AccountingStore; tokenTopUp?: TokenTopUp }): AccountingApplication {
  return {
    async recordCashEntry(value) {
      if (!isCashLedgerKind(value.kind)) {
        throw new AppError({ statusCode: 400, code: "CASH_KIND_INVALID", message: "現金帳類型不正確。" });
      }
      if (!Number.isInteger(value.amount) || value.amount <= 0) {
        throw new AppError({ statusCode: 400, code: "CASH_AMOUNT_INVALID", message: "現金金額必須是正整數。" });
      }
      if (!value.idempotencyKey.trim()) {
        throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      }
      if (value.kind === "TOKEN_REFUND") {
        throw new AppError({ statusCode: 400, code: "CASH_KIND_MANAGED", message: "Token 退款只能透過會員 Token 退款功能處理。" });
      }
      if (value.kind === "TOKEN_TOPUP") {
        if (!value.userId) {
          throw new AppError({ statusCode: 400, code: "CASH_MEMBER_REQUIRED", message: "Token 加值需要選擇會員。" });
        }
        const existing = await input.store.getByIdempotencyKey(value.idempotencyKey);
        if (existing) {
          if (existing.kind !== value.kind || existing.amount !== value.amount || existing.userId !== value.userId) {
            throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他現金帳操作。" });
          }
          return existing;
        }
        if (!input.tokenTopUp) {
          throw new AppError({ statusCode: 500, code: "TOKEN_TOPUP_UNAVAILABLE", message: "目前無法處理 Token 加值。" });
        }
        return input.tokenTopUp({ ...value, userId: value.userId });
      }
      return input.store.recordCashEntry({
        ...value,
        direction: directionForCashLedgerKind(value.kind),
      });
    },
    getSummary: (value) => input.store.getSummary(value),
    ...(input.store.voidEntry ? {
      voidEntry: async (value) => {
        if (!value.reason.trim()) throw new AppError({ statusCode: 400, code: "CASH_REASON_REQUIRED", message: "作廢帳務需要填寫原因。" });
        return input.store.voidEntry!(value);
      },
    } : {}),
    ...(input.store.correctEntry ? {
      correctEntry: async (value) => {
        if (!value.reason.trim()) throw new AppError({ statusCode: 400, code: "CASH_REASON_REQUIRED", message: "更正帳務需要填寫原因。" });
        if (!isCashLedgerKind(value.replacement.kind) || !Number.isInteger(value.replacement.amount) || value.replacement.amount <= 0) {
          throw new AppError({ statusCode: 400, code: "CASH_ENTRY_INVALID", message: "更正帳務資料不正確。" });
        }
        if (value.replacement.kind === "TOKEN_REFUND") {
          throw new AppError({ statusCode: 400, code: "CASH_KIND_MANAGED", message: "Token 退款只能透過會員 Token 退款功能處理。" });
        }
        if (value.replacement.kind === "TOKEN_TOPUP" && !value.replacement.userId) {
          throw new AppError({ statusCode: 400, code: "CASH_MEMBER_REQUIRED", message: "Token 加值需要選擇會員。" });
        }
        return input.store.correctEntry!({
          ...value,
          replacement: { ...value.replacement, direction: directionForCashLedgerKind(value.replacement.kind) },
        });
      },
    } : {}),
  };
}
