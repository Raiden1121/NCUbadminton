export type PaymentMethod = "TOKEN" | "CASH" | "ADMIN_EXEMPT";
export type PaymentPreference = "TOKEN" | "CASH";

export interface PaymentDecisionInput {
  balance: number;
  fee: number;
  isAdmin: boolean;
  paymentPreference: PaymentPreference;
}

export interface PaymentDecision {
  method: PaymentMethod;
  tokenCharge: number;
  cashAmount: number;
  nextBalance: number;
}

export function decideCheckInPayment(input: PaymentDecisionInput): PaymentDecision {
  if (!Number.isInteger(input.balance) || input.balance < 0) {
    throw new Error("Wallet balance must be a non-negative integer");
  }
  if (!Number.isInteger(input.fee) || input.fee < 0) {
    throw new Error("Fee must be a non-negative integer");
  }

  if (input.isAdmin || input.fee === 0) {
    return { method: "ADMIN_EXEMPT", tokenCharge: 0, cashAmount: 0, nextBalance: input.balance };
  }

  if (input.paymentPreference === "CASH") {
    return { method: "CASH", tokenCharge: 0, cashAmount: input.fee, nextBalance: input.balance };
  }

  if (input.balance >= input.fee) {
    return { method: "TOKEN", tokenCharge: input.fee, cashAmount: 0, nextBalance: input.balance - input.fee };
  }

  return { method: "CASH", tokenCharge: 0, cashAmount: input.fee, nextBalance: input.balance };
}
