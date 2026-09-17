import { describe, expect, it } from "vitest";
import { reservationSchema } from "@ncu-mis-badminton/api-contract";
import * as qr from "../../src/modules/check-in/domain/qr.js";

describe("stored member QR tokens", () => {
  it("encrypts and decrypts an opaque QR token with the server secret", () => {
    expect(typeof qr.encryptQrToken).toBe("function");
    expect(typeof qr.decryptQrToken).toBe("function");

    const encrypted = qr.encryptQrToken("opaque-qr-token", "test-qr-secret");
    expect(encrypted).not.toContain("opaque-qr-token");
    expect(qr.decryptQrToken(encrypted, "test-qr-secret")).toBe("opaque-qr-token");
    expect(() => qr.decryptQrToken(encrypted, "wrong-secret")).toThrow();
  });

  it("accepts the member payment preference and QR token in a reservation response", () => {
    const result = reservationSchema.parse({
      id: "reservation-1",
      bookingGroupId: "booking-group-1",
      courtSessionId: "session-1",
      status: "CONFIRMED",
      rank: 1,
      waitlistPosition: null,
      startsAt: "2026-09-20T10:00:00.000Z",
      endsAt: "2026-09-20T11:00:00.000Z",
      fee: 60,
      paymentPreference: "TOKEN",
      qrToken: "opaque-qr-token",
    });

    expect(result.paymentPreference).toBe("TOKEN");
    expect(result.qrToken).toBe("opaque-qr-token");
  });
});
