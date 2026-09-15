import { AppError } from "../../../lib/errors.js";
import { hashQrToken } from "../domain/qr.js";

export interface CheckInResult {
  checkInIds: string[];
  method: "TOKEN" | "CASH" | "ADMIN_EXEMPT";
  tokenAmount: number;
  cashAmount: number;
  nextBalance: number;
}

export interface CheckInStore {
  checkIn(input: {
    qrTokenHash: string;
    adminUserId: string;
    reservationIds: string[];
    idempotencyKey: string;
  }): Promise<CheckInResult>;
}

export interface CheckInApplication {
  checkIn(input: {
    qrToken: string;
    adminUserId: string;
    reservationIds?: string[];
    idempotencyKey: string;
  }): Promise<CheckInResult>;
}

export function createCheckInApplication(input: { store: CheckInStore; pepper: string }): CheckInApplication {
  return {
    async checkIn(value) {
      if (!value.qrToken.trim()) throw new AppError({ statusCode: 400, code: "QR_TOKEN_INVALID", message: "QR 報到碼無效。" });
      if (!value.idempotencyKey.trim()) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      return input.store.checkIn({
        qrTokenHash: hashQrToken(value.qrToken, input.pepper),
        adminUserId: value.adminUserId,
        reservationIds: value.reservationIds ?? [],
        idempotencyKey: value.idempotencyKey,
      });
    },
  };
}
