import { describe, expect, it } from "vitest";
import {
  createQrToken,
  hashQrToken,
  isSameBusinessDate,
  selectCheckInReservations,
} from "../../src/modules/check-in/domain/qr.js";
import { createCheckInApplication } from "../../src/modules/check-in/application/check-in-service.js";

describe("check-in and QR domain", () => {
  it("creates an opaque QR token and stores only its hash", () => {
    const token = createQrToken(() => Buffer.from("12345678901234567890123456789012", "hex"));
    expect(token).not.toBe(hashQrToken(token, "test-pepper"));
    expect(hashQrToken(token, "test-pepper")).toHaveLength(64);
  });

  it("allows selected confirmed reservations and rejects invalid partial check-ins", () => {
    const reservations = [
      { id: "r1", status: "CONFIRMED" as const },
      { id: "r2", status: "CONFIRMED" as const },
      { id: "r3", status: "WAITLISTED" as const },
    ];
    expect(selectCheckInReservations(reservations, ["r2"])).toEqual([reservations[1]]);
    expect(() => selectCheckInReservations(reservations, ["r3"])).toThrow("not eligible");
    expect(selectCheckInReservations(reservations, [])).toEqual([reservations[0], reservations[1]]);
  });

  it("uses the Asia/Taipei business date for QR check-in eligibility", () => {
    const now = new Date("2026-09-15T15:30:00.000Z");
    expect(isSameBusinessDate(new Date("2026-09-15T12:00:00.000Z"), now)).toBe(true);
    expect(isSameBusinessDate(new Date("2026-09-15T16:30:00.000Z"), now)).toBe(false);
  });

  it("hashes the QR token and preserves the idempotency key at the application boundary", async () => {
    let received: { qrTokenHash: string; idempotencyKey: string } | undefined;
    const application = createCheckInApplication({
      pepper: "test-pepper",
      store: {
        checkIn: async (input) => {
          received = { qrTokenHash: input.qrTokenHash, idempotencyKey: input.idempotencyKey };
          return { checkInIds: ["check-in-1"], method: "CASH", tokenAmount: 0, cashAmount: 50, nextBalance: 10 };
        },
      },
    });

    await expect(application.checkIn({
      qrToken: "opaque-qr",
      adminUserId: "admin-1",
      reservationIds: ["r1"],
      idempotencyKey: "request-1",
    })).resolves.toMatchObject({ checkInIds: ["check-in-1"], method: "CASH" });
    expect(received).toEqual({ qrTokenHash: hashQrToken("opaque-qr", "test-pepper"), idempotencyKey: "request-1" });
  });
});
