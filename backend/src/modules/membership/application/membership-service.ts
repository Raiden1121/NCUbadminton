import { AppError } from "../../../lib/errors.js";
import {
  hashPremiumCode,
  premiumPeriod,
  redeemPremiumCode,
  type PremiumCodeRedemptionStore,
} from "../domain/premium-code.js";

export interface MembershipSnapshot {
  tier: "NORMAL" | "PREMIUM";
  expiresAt: Date | null;
}

export interface MembershipApplication {
  getMembership(userId: string): Promise<MembershipSnapshot>;
  redeem(input: { userId: string; code: string }): Promise<MembershipSnapshot>;
  createCode(input: {
    createdById: string;
    durationDays: number;
    expiresAt: Date | null;
  }): Promise<{ id: string; code: string; codePrefix: string; durationDays: number; expiresAt: Date | null }>;
  revokeCode(input: { codeId: string; actorAdminId: string }): Promise<void>;
}

export interface MembershipStore extends PremiumCodeRedemptionStore {
  getMembership(userId: string): Promise<MembershipSnapshot>;
  createCode(input: {
    createdById: string;
    durationDays: number;
    expiresAt: Date | null;
  }): Promise<{ id: string; code: string; codePrefix: string; durationDays: number; expiresAt: Date | null }>;
  revokeCode(input: { codeId: string; actorAdminId: string }): Promise<void>;
}

export function createMembershipApplication(input: {
  store: MembershipStore;
  pepper: string;
  now?: () => Date;
}): MembershipApplication {
  const now = input.now ?? (() => new Date());

  return {
    getMembership: (userId) => input.store.getMembership(userId),

    async redeem({ userId, code }): Promise<MembershipSnapshot> {
      const at = now();
      const result = await redeemPremiumCode({
        code,
        userId,
        pepper: input.pepper,
        now: at,
        store: input.store,
      });
      return premiumSnapshotFromMembership({ tier: "PREMIUM", premiumExpiresAt: result.premiumExpiresAt, now: at });
    },

    async createCode({ createdById, durationDays, expiresAt }) {
      if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
        throw new AppError({ statusCode: 400, code: "PREMIUM_DURATION_INVALID", message: "Premium 有效天數不正確。" });
      }
      if (expiresAt && expiresAt <= now()) {
        throw new AppError({ statusCode: 400, code: "PREMIUM_CODE_EXPIRY_INVALID", message: "代碼有效期限必須晚於現在。" });
      }
      return input.store.createCode({ createdById, durationDays, expiresAt });
    },

    revokeCode: (value) => input.store.revokeCode(value),
  };
}

export function premiumSnapshotFromMembership(input: {
  tier: "NORMAL" | "PREMIUM";
  premiumExpiresAt: Date | null;
  now: Date;
}): MembershipSnapshot {
  if (input.tier === "PREMIUM" && input.premiumExpiresAt && input.premiumExpiresAt > input.now) {
    return { tier: "PREMIUM", expiresAt: input.premiumExpiresAt };
  }
  return { tier: "NORMAL", expiresAt: null };
}

export function calculatePremiumPeriod(input: {
  now: Date;
  currentExpiresAt: Date | null;
  durationDays: number;
}) {
  return premiumPeriod(input);
}

export function codeHashForLookup(code: string, pepper: string): string {
  return hashPremiumCode(code, pepper);
}
