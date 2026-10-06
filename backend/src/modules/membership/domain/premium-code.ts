import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import type { MembershipCodeGrant } from "../../auth/domain/roles.js";

export const MEMBERSHIP_CODE_VALIDITY_DAYS = 7;

export function validateMembershipCodeRecipients(input: {
  grant: "PREMIUM_MEMBERSHIP" | "ADMIN_ROLE" | "SUPER_ADMIN_ROLE";
  count: number;
  recipientUserIds?: string[];
}): void {
  if (!input.recipientUserIds || input.recipientUserIds.length === 0) {
    if (input.grant !== "PREMIUM_MEMBERSHIP") {
      throw new Error("Role membership codes must target designated members");
    }
    return;
  }
  if (input.recipientUserIds.length !== input.count) {
    throw new Error("Membership code recipient count must match generated code count");
  }
  if (new Set(input.recipientUserIds).size !== input.recipientUserIds.length) {
    throw new Error("Membership code recipients must be distinct");
  }
}

export function canRedeemMembershipCode(input: { recipientUserId: string | null; userId: string }): boolean {
  return input.recipientUserId === null || input.recipientUserId === input.userId;
}

export function formatMembershipCodeEmail(input: { code: string; expiresAt: Date; grant?: MembershipCodeGrant }): { subject: string; body: string } {
  const expiresOn = input.expiresAt.toISOString().slice(0, 10);
  const grant = input.grant ?? "PREMIUM_MEMBERSHIP";
  const grantLabel = grant === "SUPER_ADMIN_ROLE" ? "最高管理員" : grant === "ADMIN_ROLE" ? "管理員" : "高級會員";
  return {
    subject: `NCU MIS 羽球社｜${grantLabel}入會碼`,
    body: [
      "您好，",
      "",
      `這是 NCU MIS 羽球社寄給您的${grantLabel}入會碼：`,
      `入會碼：${input.code}`,
      `請於 ${expiresOn} 前登入平台完成兌換，每組入會碼只能使用一次。`,
      "",
      "若您沒有申請此入會碼，請聯絡社團管理員。",
    ].join("\n"),
  };
}

export function formatMembershipCodeNotification(input: { code: string; expiresAt: Date; grant: MembershipCodeGrant }): { title: string; body: string } {
  const expiresOn = input.expiresAt.toISOString().slice(0, 10);
  const grantLabel = input.grant === "SUPER_ADMIN_ROLE" ? "最高管理員" : input.grant === "ADMIN_ROLE" ? "管理員" : "高級會員";
  return {
    title: `${grantLabel}入會碼`,
    body: [
      `你的${grantLabel}入會碼：`,
      `入會碼： ${input.code}`,
      `請於 ${expiresOn} 前完成兌換，每組入會碼只能使用一次。`,
    ].join("\n"),
  };
}

export function membershipCodeExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + MEMBERSHIP_CODE_VALIDITY_DAYS * 24 * 60 * 60 * 1000);
}

export interface PremiumCodeRedemptionStore {
  redeem(input: {
    codeHash: string;
    userId: string;
    now: Date;
  }): Promise<{ premiumExpiresAt: Date | null; membershipTier?: "NORMAL" | "PREMIUM"; expectedGraduationAt?: Date | null }>;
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

function codeEncryptionKey(secret: string): Buffer {
  return createHash("sha256").update(`ncu-mis/premium-code-display:${secret}`).digest();
}

export function encryptPremiumCode(value: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", codeEncryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(normalizePremiumCode(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptPremiumCode(value: string, secret: string): string {
  const [version, encodedIv, encodedTag, encodedCiphertext] = value.split(".");
  if (version !== "v1" || !encodedIv || !encodedTag || !encodedCiphertext) throw new Error("Unsupported encrypted premium code");
  const decipher = createDecipheriv("aes-256-gcm", codeEncryptionKey(secret), Buffer.from(encodedIv, "base64url"));
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  return normalizePremiumCode(Buffer.concat([decipher.update(Buffer.from(encodedCiphertext, "base64url")), decipher.final()]).toString("utf8"));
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
}): Promise<{ premiumExpiresAt: Date | null; membershipTier?: "NORMAL" | "PREMIUM"; expectedGraduationAt?: Date | null }> {
  const normalized = normalizePremiumCode(input.code);
  if (!normalized) throw new Error("Premium code is required");

  return input.store.redeem({
    codeHash: hashPremiumCode(normalized, input.pepper),
    userId: input.userId,
    now: input.now ?? new Date(),
  });
}
