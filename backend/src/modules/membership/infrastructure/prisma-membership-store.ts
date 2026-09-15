import { Prisma, PrismaClient } from "@prisma/client";
import { createPremiumCodeValue, premiumPeriod, type PremiumCodeRedemptionStore } from "../domain/premium-code.js";
import type { MembershipSnapshot, MembershipStore } from "../application/membership-service.js";
import { AppError } from "../../../lib/errors.js";
import { hashOpaqueToken } from "../../auth/domain/session.js";

const PREMIUM_CODE_INVALID = {
  statusCode: 400,
  code: "PREMIUM_CODE_INVALID",
  message: "Premium 代碼不存在、已使用或已失效。",
} as const;

function invalidPremiumCode(): AppError {
  return new AppError(PREMIUM_CODE_INVALID);
}

function snapshot(row: { tier: "NORMAL" | "PREMIUM"; premiumExpiresAt: Date | null }, now: Date): MembershipSnapshot {
  if (row.tier === "PREMIUM" && row.premiumExpiresAt && row.premiumExpiresAt > now) {
    return { tier: "PREMIUM", expiresAt: row.premiumExpiresAt };
  }
  return { tier: "NORMAL", expiresAt: null };
}

export class PrismaMembershipStore implements MembershipStore, PremiumCodeRedemptionStore {
  constructor(private readonly prisma: PrismaClient, private readonly codePepper: string) {}

  async getMembership(userId: string): Promise<MembershipSnapshot> {
    const row = await this.prisma.membership.findUnique({ where: { userId } });
    if (!row) throw new AppError({ statusCode: 404, code: "MEMBERSHIP_NOT_FOUND", message: "找不到會員資格。" });
    return snapshot(row, new Date());
  }

  async redeem(input: { codeHash: string; userId: string; now: Date }): Promise<{ premiumExpiresAt: Date }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "PremiumCode" WHERE "codeHash" = ${input.codeHash} FOR UPDATE`);
      const code = await tx.premiumCode.findUnique({ where: { codeHash: input.codeHash } });
      if (!code || code.status !== "UNUSED" || (code.expiresAt !== null && code.expiresAt <= input.now)) {
        throw invalidPremiumCode();
      }

      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Membership" WHERE "userId" = CAST(${input.userId} AS uuid) FOR UPDATE`);
      const membership = await tx.membership.findUnique({ where: { userId: input.userId } });
      if (!membership) {
        throw new AppError({ statusCode: 404, code: "MEMBERSHIP_NOT_FOUND", message: "找不到會員資格。" });
      }

      const period = premiumPeriod({
        now: input.now,
        currentExpiresAt: membership.premiumExpiresAt,
        durationDays: code.durationDays,
        maximumExpiresAt: membership.expectedGraduationAt,
      });

      await tx.premiumCode.update({
        where: { id: code.id },
        data: { status: "REDEEMED", redeemedAt: input.now },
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
          tier: "PREMIUM",
          premiumStartedAt: period.startedAt,
          premiumExpiresAt: period.expiresAt,
        },
      });

      return { premiumExpiresAt: period.expiresAt };
    });
  }

  async createCode(input: {
    createdById: string;
    durationDays: number;
    expiresAt: Date | null;
  }): Promise<{ id: string; code: string; codePrefix: string; durationDays: number; expiresAt: Date | null }> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = createPremiumCodeValue();
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const row = await tx.premiumCode.create({
            data: {
              codeHash: hashOpaqueToken(code, this.codePepper),
              codePrefix: code.slice(0, 8),
              durationDays: input.durationDays,
              expiresAt: input.expiresAt,
              createdById: input.createdById,
            },
          });
          await tx.auditLog.create({
            data: {
              actorAdminId: input.createdById,
              action: "PREMIUM_CODE_CREATE",
              entityType: "PremiumCode",
              entityId: row.id,
              after: { codePrefix: row.codePrefix, durationDays: row.durationDays, expiresAt: row.expiresAt?.toISOString() ?? null },
            },
          });
          return row;
        });
        return {
          id: created.id,
          code,
          codePrefix: created.codePrefix,
          durationDays: created.durationDays,
          expiresAt: created.expiresAt,
        };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && attempt < 2) continue;
        throw error;
      }
    }
    throw new Error("Could not create a unique premium code");
  }

  async revokeCode(input: { codeId: string; actorAdminId: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const code = await tx.premiumCode.findUnique({ where: { id: input.codeId } });
      if (!code) throw new AppError({ statusCode: 404, code: "PREMIUM_CODE_NOT_FOUND", message: "找不到 Premium 代碼。" });
      if (code.status !== "UNUSED") throw new AppError({ statusCode: 409, code: "PREMIUM_CODE_NOT_REVOCABLE", message: "此 Premium 代碼目前無法撤銷。" });
      const revoked = await tx.premiumCode.update({ where: { id: code.id }, data: { status: "REVOKED", revokedAt: new Date() } });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "PREMIUM_CODE_REVOKE",
          entityType: "PremiumCode",
          entityId: code.id,
          before: { status: code.status },
          after: { status: revoked.status },
        },
      });
    });
  }
}
