import { AppError } from "../../../lib/errors.js";
import type { MembershipCodeGrant } from "../../auth/domain/roles.js";
import {
  hashPremiumCode,
  premiumPeriod,
  redeemPremiumCode,
  validateMembershipCodeRecipients,
  type PremiumCodeRedemptionStore,
} from "../domain/premium-code.js";

export interface MembershipSnapshot {
  tier: "NORMAL" | "PREMIUM";
  expiresAt: Date | null;
  expectedGraduationAt?: Date | null;
}

export type { MembershipCodeGrant };

export type MembershipCodeEmailStatus = "NOT_REQUESTED" | "PENDING" | "PROCESSING" | "SENT" | "FAILED" | "SKIPPED_NO_EMAIL";

export interface MembershipCodeRecipientView {
  userId: string;
  name: string;
  email: string | null;
}

export interface MembershipCodeView {
  id: string;
  code: string;
  codePrefix: string;
  grant: MembershipCodeGrant;
  expiresAt: Date;
  recipient?: MembershipCodeRecipientView | null;
  emailStatus?: MembershipCodeEmailStatus;
}

export interface MembershipCodeRecordView {
  id: string;
  code: string | null;
  codePrefix: string;
  grant: MembershipCodeGrant;
  status: "UNUSED" | "REDEEMED" | "REVOKED";
  expiresAt: Date | null;
  createdAt: Date;
  redeemedAt: Date | null;
  revokedAt: Date | null;
  recipient?: MembershipCodeRecipientView | null;
  emailStatus?: MembershipCodeEmailStatus;
}

export interface MembershipApplication {
  getMembership(userId: string): Promise<MembershipSnapshot>;
  redeem(input: { userId: string; code: string }): Promise<MembershipSnapshot>;
  createCode(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    recipientUserId?: string;
    createdAt?: Date;
  }): Promise<MembershipCodeView>;
  createCodes?(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    count: number;
    recipientUserIds?: string[];
    createdAt?: Date;
  }): Promise<MembershipCodeView[]>;
  listCodes?(input?: { viewerRole?: "MEMBER" | "ADMIN" | "SUPER_ADMIN" }): Promise<MembershipCodeRecordView[]>;
  revokeCode(input: { codeId: string; actorAdminId: string }): Promise<void>;
  deleteCode?(input: { codeId: string; actorAdminId: string }): Promise<void>;
}

export interface MembershipStore extends PremiumCodeRedemptionStore {
  getMembership(userId: string): Promise<MembershipSnapshot>;
  createCode(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    recipientUserId?: string;
    createdAt?: Date;
  }): Promise<MembershipCodeView>;
  createCodes?(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    count: number;
    recipientUserIds?: string[];
    createdAt?: Date;
  }): Promise<MembershipCodeView[]>;
  listCodes?(input?: { viewerRole?: "MEMBER" | "ADMIN" | "SUPER_ADMIN" }): Promise<MembershipCodeRecordView[]>;
  revokeCode(input: { codeId: string; actorAdminId: string }): Promise<void>;
  deleteCode?(input: { codeId: string; actorAdminId: string }): Promise<void>;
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

    async createCode({ createdById, grant, recipientUserId, createdAt }) {
      if (grant !== "PREMIUM_MEMBERSHIP" && grant !== "ADMIN_ROLE" && grant !== "SUPER_ADMIN_ROLE") {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_GRANT_INVALID", message: "入會碼類型不正確。" });
      }
      try {
        validateMembershipCodeRecipients({ grant, count: 1, ...(recipientUserId ? { recipientUserIds: [recipientUserId] } : {}) });
      } catch (error) {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_RECIPIENTS_INVALID", message: error instanceof Error ? error.message : "入會碼收件會員設定不正確。" });
      }
      return input.store.createCode({ createdById, grant, ...(recipientUserId ? { recipientUserId } : {}), createdAt: createdAt ?? now() });
    },

    async createCodes({ createdById, grant, count, recipientUserIds, createdAt }) {
      if (grant !== "PREMIUM_MEMBERSHIP" && grant !== "ADMIN_ROLE" && grant !== "SUPER_ADMIN_ROLE") {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_GRANT_INVALID", message: "入會碼類型不正確。" });
      }
      if (!Number.isInteger(count) || count < 1 || count > 50) {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_COUNT_INVALID", message: "一次只能產生 1 到 50 組入會碼。" });
      }
      try {
        validateMembershipCodeRecipients({ grant, count, ...(recipientUserIds ? { recipientUserIds } : {}) });
      } catch (error) {
        throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_RECIPIENTS_INVALID", message: error instanceof Error ? error.message : "入會碼收件會員設定不正確。" });
      }
      if (recipientUserIds?.length && !input.store.createCodes) {
        throw new AppError({ statusCode: 501, code: "MEMBERSHIP_CODE_TARGETING_UNAVAILABLE", message: "指定會員入會碼功能尚未啟用。" });
      }
      if (input.store.createCodes) return input.store.createCodes({ createdById, grant, count, ...(recipientUserIds ? { recipientUserIds } : {}), createdAt: createdAt ?? now() });
      const results: MembershipCodeView[] = [];
      for (let index = 0; index < count; index += 1) {
        results.push(await input.store.createCode({ createdById, grant, createdAt: createdAt ?? now() }));
      }
      return results;
    },

    ...(input.store.listCodes ? { listCodes: (value?: { viewerRole?: "MEMBER" | "ADMIN" | "SUPER_ADMIN" }) => input.store.listCodes!(value) } : {}),
    revokeCode: (value) => input.store.revokeCode(value),
    ...(input.store.deleteCode ? { deleteCode: (value: { codeId: string; actorAdminId: string }) => input.store.deleteCode!(value) } : {}),
  };
}

export function premiumSnapshotFromMembership(input: {
  tier: "NORMAL" | "PREMIUM";
  premiumExpiresAt: Date | null;
  now: Date;
  expectedGraduationAt?: Date | null;
}): MembershipSnapshot {
  if (input.tier === "PREMIUM") {
    return {
      tier: "PREMIUM",
      expiresAt: null,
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
