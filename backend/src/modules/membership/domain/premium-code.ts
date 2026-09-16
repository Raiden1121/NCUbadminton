import { createHmac, randomBytes } from "node:crypto";

export const MEMBERSHIP_CODE_VALIDITY_DAYS = 7;

export function membershipCodeExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + MEMBERSHIP_CODE_VALIDITY_DAYS * 24 * 60 * 60 * 1000);
}

export interface PremiumCodeRedemptionStore {
  redeem(input: {
    codeHash: string;
    userId: string;
    now: Date;
  }): Promise<{ premiumExpiresAt: Date; membershipTier?: "NORMAL" | "PREMIUM"; expectedGraduationAt?: Date | null }>;
}

export interface PremiumPeriodInput {
  now: Date;
  currentExpiresAt: Date | null;
  durationDays: number;
  maximumExpiresAt?: Date | null;
}

export function normalizePremiumCode(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function hashPremiumCode(value: string, pepper: string): string {
  const normalized = normalizePremiumCode(value);
  return createHmac("sha256", pepper).update(normalized).digest("hex");
}

export function createPremiumCodeValue(nextBytes: () => Buffer = () => randomBytes(9)): string {
  return `NCU-${nextBytes().toString("hex").toUpperCase()}`;
}

export function premiumPeriod(input: PremiumPeriodInput): { startedAt: Date; expiresAt: Date } {
  if (!Number.isInteger(input.durationDays) || input.durationDays <= 0) {
    throw new Error("Premium duration must be a positive integer");
  }

  const startedAt = input.currentExpiresAt && input.currentExpiresAt > input.now
    ? input.currentExpiresAt
    : input.now;
  const calculatedExpiresAt = new Date(startedAt.getTime() + input.durationDays * 24 * 60 * 60 * 1000);
  const expiresAt = input.maximumExpiresAt && input.maximumExpiresAt < calculatedExpiresAt
    ? new Date(input.maximumExpiresAt)
    : calculatedExpiresAt;
  return { startedAt, expiresAt };
}

export async function redeemPremiumCode(input: {
  code: string;
  userId: string;
  pepper: string;
  now?: Date;
  store: PremiumCodeRedemptionStore;
}): Promise<{ premiumExpiresAt: Date; membershipTier?: "NORMAL" | "PREMIUM"; expectedGraduationAt?: Date | null }> {
  const normalized = normalizePremiumCode(input.code);
  if (!normalized) throw new Error("Premium code is required");

  return input.store.redeem({
    codeHash: hashPremiumCode(normalized, input.pepper),
    userId: input.userId,
    now: input.now ?? new Date(),
  });
}
