import { AppError } from "../../../lib/errors.js";
import type { MembershipCodeGrant } from "../../auth/domain/roles.js";
import {
  hashPremiumCode,
  premiumPeriod,
  redeemPremiumCode,
  type PremiumCodeRedemptionStore,
} from "../domain/premium-code.js";

export interface MembershipSnapshot {
  tier: "NORMAL" | "PREMIUM";
  expiresAt: Date | null;
  expectedGraduationAt?: Date | null;
}

export type { MembershipCodeGrant };

export interface MembershipCodeView {
  id: string;
  code: string;
  codePrefix: string;
  grant: MembershipCodeGrant;
  expiresAt: Date;
}

export interface MembershipApplication {
  getMembership(userId: string): Promise<MembershipSnapshot>;
  redeem(input: { userId: string; code: string }): Promise<MembershipSnapshot>;
  createCode(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    createdAt?: Date;
  }): Promise<MembershipCodeView>;
  createCodes?(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    count: number;
    createdAt?: Date;
  }): Promise<MembershipCodeView[]>;
  revokeCode(input: { codeId: string; actorAdminId: string }): Promise<void>;
}

export interface MembershipStore extends PremiumCodeRedemptionStore {
  getMembership(userId: string): Promise<MembershipSnapshot>;
  createCode(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    createdAt?: Date;
  }): Promise<MembershipCodeView>;
  createCodes?(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    count: number;
    createdAt?: Date;
  }): Promise<MembershipCodeView[]>;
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
      return premiumSnapshotFromMembership({
        tier: result.membershipTier ?? "PREMIUM",
        premiumExpiresAt: result.premiumExpiresAt,
        now: at,
        ...(result.expectedGraduationAt !== undefined ? { expectedGraduationAt: result.expectedGraduationAt } : {}),
      });
    },

    async createCode({ createdById, grant, createdAt }) {
      if (grant !== "PREMIUM_MEMBERSHIP" && grant !== "ADMIN_ROLE" && grant !== "SUPER_ADMIN_ROLE") {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_GRANT_INVALID", message: "入會碼類型不正確。" });
      }
      return input.store.createCode({ createdById, grant, createdAt: createdAt ?? now() });
    },

    async createCodes({ createdById, grant, count, createdAt }) {
      if (grant !== "PREMIUM_MEMBERSHIP" && grant !== "ADMIN_ROLE" && grant !== "SUPER_ADMIN_ROLE") {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_GRANT_INVALID", message: "入會碼類型不正確。" });
      }
      if (!Number.isInteger(count) || count < 1 || count > 50) {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_COUNT_INVALID", message: "一次只能產生 1 到 50 組入會碼。" });
      }
      if (input.store.createCodes) return input.store.createCodes({ createdById, grant, count, createdAt: createdAt ?? now() });
      const results: MembershipCodeView[] = [];
      for (let index = 0; index < count; index += 1) {
        results.push(await input.store.createCode({ createdById, grant, createdAt: createdAt ?? now() }));
      }
      return results;
    },

    revokeCode: (value) => input.store.revokeCode(value),
  };
}

export function premiumSnapshotFromMembership(input: {
  tier: "NORMAL" | "PREMIUM";
  premiumExpiresAt: Date | null;
  now: Date;
  expectedGraduationAt?: Date | null;
}): MembershipSnapshot {
  if (input.tier === "PREMIUM" && input.premiumExpiresAt && input.premiumExpiresAt > input.now) {
    return {
      tier: "PREMIUM",
      expiresAt: input.premiumExpiresAt,
      ...(input.expectedGraduationAt !== undefined ? { expectedGraduationAt: input.expectedGraduationAt } : {}),
    };
  }
  return {
    tier: "NORMAL",
    expiresAt: null,
    ...(input.expectedGraduationAt !== undefined ? { expectedGraduationAt: input.expectedGraduationAt } : {}),
  };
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
