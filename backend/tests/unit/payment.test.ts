import { describe, expect, it } from "vitest";
import { decideCheckInPayment } from "../../src/modules/wallet/domain/payment.js";

describe("decideCheckInPayment", () => {
  it("charges the full fee from Token when the balance is sufficient", () => {
    expect(decideCheckInPayment({ balance: 100, fee: 30, isAdmin: false, paymentPreference: "TOKEN" })).toEqual({
      method: "TOKEN",
      tokenCharge: 30,
      cashAmount: 0,
      nextBalance: 70,
    });
  });

  it("requires full cash payment when Token is insufficient", () => {
    expect(decideCheckInPayment({ balance: 20, fee: 30, isAdmin: false, paymentPreference: "TOKEN" })).toEqual({
      method: "CASH",
      tokenCharge: 0,
      cashAmount: 30,
      nextBalance: 20,
    });
  });

  it("does not charge an admin", () => {
    expect(decideCheckInPayment({ balance: 0, fee: 30, isAdmin: true, paymentPreference: "CASH" })).toEqual({
      method: "ADMIN_EXEMPT",
      tokenCharge: 0,
      cashAmount: 0,
      nextBalance: 0,
    });
  });

  it("uses full cash when the member selected cash at reservation time", () => {
    expect(decideCheckInPayment({ balance: 100, fee: 30, isAdmin: false, paymentPreference: "CASH" })).toEqual({
      method: "CASH",
      tokenCharge: 0,
      cashAmount: 30,
      nextBalance: 100,
    });
  });
});
