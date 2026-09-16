import { Prisma, PrismaClient } from "@prisma/client";
import { createPremiumCodeValue, hashPremiumCode, membershipCodeExpiresAt, type PremiumCodeRedemptionStore } from "../domain/premium-code.js";
import type { MembershipCodeView, MembershipSnapshot, MembershipStore } from "../application/membership-service.js";
import { AppError } from "../../../lib/errors.js";
import { canIssueMembershipCode, isAdminRole, type MembershipCodeGrant } from "../../auth/domain/roles.js";
import { effectiveMembership } from "../domain/graduation.js";

const PREMIUM_CODE_INVALID = {
  statusCode: 400,
  code: "PREMIUM_CODE_INVALID",
  message: "Premium 代碼不存在、已使用或已失效。",
} as const;

function invalidPremiumCode(): AppError {
  return new AppError(PREMIUM_CODE_INVALID);
}

function snapshot(row: { tier: "NORMAL" | "PREMIUM"; premiumExpiresAt: Date | null; expectedGraduationAt: Date | null }, now: Date): MembershipSnapshot {
  const result = effectiveMembership({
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
    const row = await this.prisma.membership.findUnique({ where: { userId } });
    if (!row) throw new AppError({ statusCode: 404, code: "MEMBERSHIP_NOT_FOUND", message: "找不到會員資格。" });
    return snapshot(row, new Date());
  }

  async redeem(input: { codeHash: string; userId: string; now: Date }): Promise<{ premiumExpiresAt: Date; membershipTier: "NORMAL" | "PREMIUM"; expectedGraduationAt: Date | null }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "PremiumCode" WHERE "codeHash" = ${input.codeHash} FOR UPDATE`);
      const code = await tx.premiumCode.findUnique({ where: { codeHash: input.codeHash } });
      const expiresAt = code?.expiresAt ?? (code ? membershipCodeExpiresAt(code.createdAt) : null);
      if (!code || code.status !== "UNUSED" || (expiresAt !== null && expiresAt <= input.now)) {
        throw invalidPremiumCode();
      }

      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id" = CAST(${input.userId} AS uuid) FOR UPDATE`);
      const owner = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true, role: true } });
      if (!owner) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到會員帳號。" });
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Membership" WHERE "userId" = CAST(${input.userId} AS uuid) FOR UPDATE`);
      const membership = await tx.membership.findUnique({ where: { userId: input.userId } });
      if (!membership) {
        throw new AppError({ statusCode: 404, code: "MEMBERSHIP_NOT_FOUND", message: "找不到會員資格。" });
      }

      let premiumStartedAt = membership.premiumExpiresAt && membership.premiumExpiresAt > input.now
        ? membership.premiumExpiresAt
        : input.now;
      let premiumExpiresAt = membership.premiumExpiresAt;
      let nextRole = owner.role;
      if (code.grant === "PREMIUM_MEMBERSHIP") {
        if (!membership.expectedGraduationAt) {
          throw new AppError({ statusCode: 409, code: "PREMIUM_GRADUATION_UNAVAILABLE", message: "Portal 尚未提供可辨識的畢業日期，暫時無法啟用高級會員。" });
        }
        if (membership.expectedGraduationAt <= input.now) {
          throw new AppError({ statusCode: 409, code: "MEMBERSHIP_GRADUATED", message: "Portal 顯示會員已畢業，無法啟用高級會員。" });
        }
        if (membership.premiumExpiresAt && membership.premiumExpiresAt >= membership.expectedGraduationAt && membership.tier === "PREMIUM") {
          throw new AppError({ statusCode: 409, code: "MEMBERSHIP_ALREADY_PREMIUM", message: "目前已是有效的高級會員。" });
        }
        premiumExpiresAt = membership.expectedGraduationAt;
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
          before: { status: code.status, userRole: owner.role, membershipTier: membership.tier },
          after: { status: "REDEEMED", grant: code.grant, userRole: nextRole, membershipTier: code.grant === "PREMIUM_MEMBERSHIP" ? "PREMIUM" : membership.tier },
        },
      });

      const effective = effectiveMembership({
        tier: code.grant === "PREMIUM_MEMBERSHIP" ? "PREMIUM" : membership.tier,
        premiumExpiresAt,
        expectedGraduationAt: membership.expectedGraduationAt,
        now: input.now,
      });
      return {
        premiumExpiresAt: premiumExpiresAt ?? input.now,
        membershipTier: effective.tier,
        expectedGraduationAt: membership.expectedGraduationAt,
      };
    });
  }

  async createCode(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    createdAt?: Date;
  }): Promise<MembershipCodeView> {
    const [created] = await this.createCodes({ ...input, count: 1 });
    if (!created) throw new Error("Could not create membership code");
    return created;
  }

  async createCodes(input: {
    createdById: string;
    grant: MembershipCodeGrant;
    count: number;
    createdAt?: Date;
  }): Promise<MembershipCodeView[]> {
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
          const rows = [];
          for (const code of codes) {
            const row = await tx.premiumCode.create({
              data: {
                codeHash: hashPremiumCode(code, this.codePepper),
                codePrefix: code.slice(0, 8),
                grant: input.grant,
                expiresAt: membershipCodeExpiresAt(createdAt),
                createdAt,
                createdById: input.createdById,
              },
            });
            await tx.auditLog.create({
              data: {
                actorAdminId: input.createdById,
                action: "PREMIUM_CODE_CREATE",
                entityType: "PremiumCode",
                entityId: row.id,
                after: { codePrefix: row.codePrefix, grant: row.grant, expiresAt: row.expiresAt?.toISOString() ?? null },
              },
            });
            rows.push(row);
          }
          return rows;
        });
        return created.map((row, index) => ({
          id: row.id,
          code: codes[index]!,
          codePrefix: row.codePrefix,
          grant: row.grant,
          expiresAt: row.expiresAt ?? membershipCodeExpiresAt(row.createdAt),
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
      const code = await tx.premiumCode.findUnique({ where: { id: input.codeId } });
      if (!code) throw new AppError({ statusCode: 404, code: "PREMIUM_CODE_NOT_FOUND", message: "找不到入會碼。" });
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
}
