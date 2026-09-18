import { Prisma, PrismaClient } from "@prisma/client";
import { canRedeemMembershipCode, createPremiumCodeValue, decryptPremiumCode, encryptPremiumCode, hashPremiumCode, membershipCodeExpiresAt, validateMembershipCodeRecipients, type PremiumCodeRedemptionStore } from "../domain/premium-code.js";
import type { MembershipCodeEmailStatus, MembershipCodeRecipientView, MembershipCodeRecordView, MembershipCodeView, MembershipSnapshot, MembershipStore } from "../application/membership-service.js";
import { AppError } from "../../../lib/errors.js";
import { canIssueMembershipCode, isAdminRole, isSuperAdminRole, type MembershipCodeGrant } from "../../auth/domain/roles.js";
import { effectiveMembership } from "../domain/graduation.js";
import { queueMembershipCodeEmailInTransaction } from "../../notifications/infrastructure/prisma-notification-events.js";

const PREMIUM_CODE_INVALID = {
  statusCode: 400,
  code: "PREMIUM_CODE_INVALID",
  message: "Premium 代碼不存在、已使用或已失效。",
} as const;

function invalidPremiumCode(): AppError {
  return new AppError(PREMIUM_CODE_INVALID);
}

function recipientView(user: {
  id: string;
  displayName: string | null;
  portalIdentity: { chineseName: string | null; email: string | null } | null;
}): MembershipCodeRecipientView {
  return {
    userId: user.id,
    name: user.portalIdentity?.chineseName || user.displayName || "未命名會員",
    email: user.portalIdentity?.email ?? null,
  };
}

function snapshot(row: { tier: "NORMAL" | "PREMIUM"; premiumExpiresAt: Date | null; expectedGraduationAt: Date | null; user?: { role: "MEMBER" | "ADMIN" | "SUPER_ADMIN" } | null }, now: Date): MembershipSnapshot {
  const result = effectiveMembership({
    role: row.user?.role,
    tier: row.tier,
    premiumExpiresAt: row.premiumExpiresAt,
    expectedGraduationAt: row.expectedGraduationAt,
    now,
  });
  return { ...result, expectedGraduationAt: row.expectedGraduationAt };
}

export class PrismaMembershipStore implements MembershipStore, PremiumCodeRedemptionStore {
  constructor(private readonly prisma: PrismaClient, private readonly codePepper: string) {}

  async getMembership(userId: string): Promise<MembershipSnapshot> {
    const row = await this.prisma.membership.findUnique({ where: { userId }, include: { user: { select: { role: true } } } });
    if (!row) throw new AppError({ statusCode: 404, code: "MEMBERSHIP_NOT_FOUND", message: "找不到會員資格。" });
    return snapshot(row, new Date());
  }

  async listCodes(input?: { viewerRole?: "MEMBER" | "ADMIN" | "SUPER_ADMIN" }): Promise<MembershipCodeRecordView[]> {
    const rows = await this.prisma.premiumCode.findMany({
      ...(input?.viewerRole === "SUPER_ADMIN" ? {} : { where: { grant: "PREMIUM_MEMBERSHIP" } }),
      include: {
        recipientUser: { select: { id: true, displayName: true, portalIdentity: { select: { chineseName: true, email: true } } } },
        emailDelivery: { select: { status: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.codeCiphertext ? decryptPremiumCode(row.codeCiphertext, this.codePepper) : null,
      codePrefix: row.codePrefix,
      grant: row.grant,
      status: row.status,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      redeemedAt: row.redeemedAt,
      revokedAt: row.revokedAt,
      recipient: row.recipientUser ? recipientView(row.recipientUser) : null,
      emailStatus: (row.emailDelivery?.status as MembershipCodeEmailStatus | undefined) ?? "NOT_REQUESTED",
    }));
  }

  async redeem(input: { codeHash: string; userId: string; now: Date }): Promise<{ premiumExpiresAt: Date | null; membershipTier: "NORMAL" | "PREMIUM"; expectedGraduationAt: Date | null }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "PremiumCode" WHERE "codeHash" = ${input.codeHash} FOR UPDATE`);
      const code = await tx.premiumCode.findUnique({ where: { codeHash: input.codeHash } });
      const expiresAt = code?.expiresAt ?? (code ? membershipCodeExpiresAt(code.createdAt) : null);
      if (!code || code.status !== "UNUSED" || (expiresAt !== null && expiresAt <= input.now)) {
        throw invalidPremiumCode();
      }
      if (!canRedeemMembershipCode({ recipientUserId: code.recipientUserId, userId: input.userId })) {
        throw invalidPremiumCode();
      }
      if (code.grant !== "PREMIUM_MEMBERSHIP" && !code.recipientUserId) {
        throw invalidPremiumCode();
      }

      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id" = CAST(${input.userId} AS uuid) FOR UPDATE`);
      const owner = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true, role: true } });
      if (!owner) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到會員帳號。" });
      if (code.grant !== "PREMIUM_MEMBERSHIP" && isAdminRole(owner.role)) {
        throw invalidPremiumCode();
      }
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Membership" WHERE "userId" = CAST(${input.userId} AS uuid) FOR UPDATE`);
      const membership = await tx.membership.findUnique({ where: { userId: input.userId } });
      if (!membership) {
        throw new AppError({ statusCode: 404, code: "MEMBERSHIP_NOT_FOUND", message: "找不到會員資格。" });
      }

      const premiumStartedAt = input.now;
      const currentEffectiveMembership = effectiveMembership({
        role: owner.role,
        tier: membership.tier,
        premiumExpiresAt: membership.premiumExpiresAt,
        expectedGraduationAt: membership.expectedGraduationAt,
        now: input.now,
      });
      let premiumExpiresAt = membership.premiumExpiresAt;
      let nextRole = owner.role;
      if (code.grant === "PREMIUM_MEMBERSHIP") {
        if (currentEffectiveMembership.tier === "PREMIUM") {
          throw new AppError({ statusCode: 409, code: "MEMBERSHIP_ALREADY_PREMIUM", message: "目前已是有效的高級會員。" });
        }
        premiumExpiresAt = null;
      } else if (code.grant === "ADMIN_ROLE") {
        nextRole = owner.role === "SUPER_ADMIN" ? owner.role : "ADMIN";
      } else if (code.grant === "SUPER_ADMIN_ROLE") {
        nextRole = "SUPER_ADMIN";
      }

      await tx.premiumCode.update({
        where: { id: code.id },
        data: { status: "REDEEMED", redeemedAt: input.now, expiresAt },
      });
      await tx.premiumRedemption.create({
        data: {
          premiumCodeId: code.id,
          userId: input.userId,
          redeemedAt: input.now,
        },
      });
      await tx.membership.update({
        where: { id: membership.id },
        data: {
          ...(code.grant === "PREMIUM_MEMBERSHIP"
            ? { tier: "PREMIUM", premiumStartedAt, premiumExpiresAt }
            : {}),
        },
      });
      if (nextRole !== owner.role) {
        await tx.user.update({ where: { id: owner.id }, data: { role: nextRole } });
      }
      await tx.auditLog.create({
        data: {
          actorAdminId: code.createdById,
          action: "MEMBERSHIP_CODE_REDEEM",
          entityType: "PremiumCode",
          entityId: code.id,
          before: { status: code.status, userRole: owner.role, membershipTier: currentEffectiveMembership.tier },
          after: {
            status: "REDEEMED",
            grant: code.grant,
            userRole: nextRole,
            membershipTier: effectiveMembership({
              role: nextRole,
              tier: code.grant === "PREMIUM_MEMBERSHIP" ? "PREMIUM" : membership.tier,
              premiumExpiresAt,
              expectedGraduationAt: membership.expectedGraduationAt,
              now: input.now,
            }).tier,
          },
        },
      });

      const effective = effectiveMembership({
        role: nextRole,
        tier: code.grant === "PREMIUM_MEMBERSHIP" ? "PREMIUM" : membership.tier,
        premiumExpiresAt,
        expectedGraduationAt: membership.expectedGraduationAt,
        now: input.now,
      });
      return {
        premiumExpiresAt,
        membershipTier: effective.tier,
        expectedGraduationAt: membership.expectedGraduationAt,
      };
    });
  }

  async createCode(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    recipientUserId?: string;
    createdAt?: Date;
  }): Promise<MembershipCodeView> {
    const [created] = await this.createCodes({ ...input, count: 1, ...(input.recipientUserId ? { recipientUserIds: [input.recipientUserId] } : {}) });
    if (!created) throw new Error("Could not create membership code");
    return created;
  }

  async createCodes(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    count: number;
    recipientUserIds?: string[];
    createdAt?: Date;
  }): Promise<MembershipCodeView[]> {
    try {
      validateMembershipCodeRecipients({ grant: input.grant, count: input.count, ...(input.recipientUserIds ? { recipientUserIds: input.recipientUserIds } : {}) });
    } catch (error) {
      throw new AppError({ statusCode: 400, code: "MEMBERSHIP_CODE_RECIPIENTS_INVALID", message: error instanceof Error ? error.message : "入會碼收件會員設定不正確。" });
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const codes = Array.from({ length: input.count }, () => createPremiumCodeValue());
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const creator = await tx.user.findUnique({ where: { id: input.createdById }, select: { role: true } });
          if (!creator || !isAdminRole(creator.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以產生入會碼。" });
          if (!canIssueMembershipCode(creator.role, input.grant)) {
            throw new AppError({ statusCode: 403, code: "SUPER_ADMIN_REQUIRED", message: "只有最高管理員可以產生管理員入會碼。" });
          }
          const createdAt = input.createdAt ?? new Date();
          const recipientUserIds = input.recipientUserIds ?? [];
          const recipientUsers = recipientUserIds.length > 0
            ? await tx.user.findMany({
                where: { id: { in: recipientUserIds } },
                select: {
                  id: true,
                  role: true,
                  displayName: true,
                  portalIdentity: { select: { chineseName: true, email: true } },
                  membership: { select: { tier: true, premiumExpiresAt: true, expectedGraduationAt: true } },
                },
              })
            : [];
          if (recipientUsers.length !== recipientUserIds.length) {
            throw new AppError({ statusCode: 404, code: "MEMBERSHIP_CODE_RECIPIENT_NOT_FOUND", message: "找不到指定的會員。" });
          }
          const recipientById = new Map(recipientUsers.map((user) => [user.id, user]));
          for (const recipientUserId of recipientUserIds) {
            const recipient = recipientById.get(recipientUserId);
            if (!recipient || recipient.role !== "MEMBER") {
              throw new AppError({ statusCode: 409, code: "MEMBERSHIP_CODE_RECIPIENT_NOT_MEMBER", message: "入會碼只能寄送給一般會員。" });
            }
            const tier = recipient.membership
              ? effectiveMembership({
                  role: recipient.role,
                  tier: recipient.membership.tier,
                  premiumExpiresAt: recipient.membership.premiumExpiresAt,
                  expectedGraduationAt: recipient.membership.expectedGraduationAt,
                  now: createdAt,
                }).tier
              : "NORMAL";
            if (tier !== "NORMAL") {
              throw new AppError({ statusCode: 409, code: "MEMBERSHIP_CODE_RECIPIENT_NOT_NORMAL", message: "入會碼只能寄送給一般會員。" });
            }
          }
          const rows = [];
          for (const [index, code] of codes.entries()) {
            const recipientUserId = recipientUserIds[index];
            const row = await tx.premiumCode.create({
              data: {
                codeHash: hashPremiumCode(code, this.codePepper),
                codeCiphertext: encryptPremiumCode(code, this.codePepper),
                codePrefix: code.slice(0, 8),
                grant: input.grant,
                expiresAt: membershipCodeExpiresAt(createdAt),
                createdAt,
                createdById: input.createdById,
                ...(recipientUserId ? { recipientUserId } : {}),
              },
            });
            const recipient = recipientUserId ? recipientById.get(recipientUserId) : undefined;
            const emailStatus = recipientUserId
              ? await queueMembershipCodeEmailInTransaction(tx, { premiumCodeId: row.id, userId: recipientUserId, createdById: input.createdById, grant: input.grant })
              : "NOT_REQUESTED" as const;
            await tx.auditLog.create({
              data: {
                actorAdminId: input.createdById,
                action: "PREMIUM_CODE_CREATE",
                entityType: "PremiumCode",
                entityId: row.id,
                after: { codePrefix: row.codePrefix, grant: row.grant, expiresAt: row.expiresAt?.toISOString() ?? null, recipientUserId: row.recipientUserId },
              },
            });
            rows.push({ row, code, recipient, emailStatus });
          }
          return rows;
        });
        return created.map(({ row, code, recipient, emailStatus }) => ({
          id: row.id,
          code,
          codePrefix: row.codePrefix,
          grant: row.grant,
          expiresAt: row.expiresAt ?? membershipCodeExpiresAt(row.createdAt),
          recipient: recipient ? recipientView(recipient) : null,
          emailStatus,
        }));
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && attempt < 2) continue;
        throw error;
      }
    }
    throw new Error("Could not create unique membership codes");
  }

  async revokeCode(input: { codeId: string; actorAdminId: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.actorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以撤銷入會碼。" });
      const code = await tx.premiumCode.findUnique({ where: { id: input.codeId } });
      if (!code) throw new AppError({ statusCode: 404, code: "PREMIUM_CODE_NOT_FOUND", message: "找不到入會碼。" });
      if (code.grant !== "PREMIUM_MEMBERSHIP" && !isSuperAdminRole(operator.role)) {
        throw new AppError({ statusCode: 403, code: "SUPER_ADMIN_REQUIRED", message: "只有最高管理員可以管理角色入會碼。" });
      }
      if (code.status !== "UNUSED") throw new AppError({ statusCode: 409, code: "PREMIUM_CODE_NOT_REVOCABLE", message: "此入會碼目前無法撤銷。" });
      const revoked = await tx.premiumCode.update({ where: { id: code.id }, data: { status: "REVOKED", revokedAt: new Date() } });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "MEMBERSHIP_CODE_REVOKE",
          entityType: "PremiumCode",
          entityId: code.id,
          before: { status: code.status },
          after: { status: revoked.status },
        },
      });
    });
  }

  async deleteCode(input: { codeId: string; actorAdminId: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const operator = await tx.user.findUnique({ where: { id: input.actorAdminId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以刪除入會碼。" });
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "PremiumCode" WHERE "id" = CAST(${input.codeId} AS uuid) FOR UPDATE`);
      const code = await tx.premiumCode.findUnique({ where: { id: input.codeId }, include: { redemption: { select: { id: true } } } });
      if (!code) throw new AppError({ statusCode: 404, code: "PREMIUM_CODE_NOT_FOUND", message: "找不到入會碼。" });
      if (code.grant !== "PREMIUM_MEMBERSHIP" && !isSuperAdminRole(operator.role)) {
        throw new AppError({ statusCode: 403, code: "SUPER_ADMIN_REQUIRED", message: "只有最高管理員可以管理角色入會碼。" });
      }
      if (code.status === "REDEEMED" || code.redemption) {
        throw new AppError({ statusCode: 409, code: "PREMIUM_CODE_REDEEMED_NOT_DELETABLE", message: "已兌換的入會碼不能永久刪除，必須保留會員資格與稽核紀錄。" });
      }
      await tx.premiumCode.delete({ where: { id: code.id } });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "PREMIUM_CODE_DELETE",
          entityType: "PremiumCode",
          entityId: code.id,
          before: { status: code.status, codePrefix: code.codePrefix, grant: code.grant },
          after: { deleted: true },
        },
      });
    });
  }
}
