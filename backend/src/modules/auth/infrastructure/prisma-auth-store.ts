import { PrismaClient, Prisma } from "@prisma/client";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";
import type { AuthStore } from "../application/auth-service.js";
import { getAcademicProfile } from "../domain/portal-identity.js";
import type { NormalizedPortalIdentity, PortalRecord } from "../domain/portal-identity.js";
import type { ProvisionedAccount } from "../application/provision-user.js";
import { effectiveMembership } from "../../membership/domain/graduation.js";
import { violationCyclePeriod } from "../../violations/domain/penalty.js";

const PROVIDER = "ncu-portal";

function jsonValue(value: PortalRecord | null): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return value ?? Prisma.JsonNull;
}

function toRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | null {
  if (value === null || value === undefined || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function toAccount(user: {
  id: string;
  role: "MEMBER" | "ADMIN" | "SUPER_ADMIN";
  membership: { tier: "NORMAL" | "PREMIUM"; premiumExpiresAt: Date | null; expectedGraduationAt?: Date | null } | null;
}): ProvisionedAccount {
  const membership = user.membership
    ? effectiveMembership({
        role: user.role,
        tier: user.membership.tier,
        premiumExpiresAt: user.membership.premiumExpiresAt,
        expectedGraduationAt: user.membership.expectedGraduationAt ?? null,
        now: new Date(),
      })
    : { tier: "NORMAL" as const, expiresAt: null };
  return {
    id: user.id,
    role: user.role,
    membershipTier: membership.tier,
    membershipExpiresAt: user.membership?.premiumExpiresAt ?? null,
  };
}

function portalIdentityData(identity: NormalizedPortalIdentity): Prisma.PortalIdentityCreateWithoutUserInput {
  return {
    provider: PROVIDER,
    portalId: identity.portalId,
    identifier: identity.identifier,
    chineseName: identity.chineseName,
    studentId: identity.studentId,
    academyRecords: jsonValue(identity.academyRecords),
    facultyRecords: jsonValue(identity.facultyRecords),
    email: identity.email,
    syncedAt: new Date(),
  };
}

export class PrismaAuthStore implements AuthStore {
  constructor(private readonly prisma: PrismaClient) {}

  async save(input: { stateHash: string; expiresAt: Date; redirectUri?: string; returnPath?: string }): Promise<void> {
    await this.prisma.oAuthLoginAttempt.create({
      data: {
        stateHash: input.stateHash,
        redirectUri: input.redirectUri ?? "configured",
        ...(input.returnPath ? { returnPath: input.returnPath } : {}),
        expiresAt: input.expiresAt,
      },
    });
  }

  async consume(stateHash: string, now: Date): Promise<boolean> {
    const result = await this.prisma.oAuthLoginAttempt.updateMany({
      where: {
        stateHash,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    return result.count === 1;
  }

  async findByPortalId(portalId: bigint): Promise<ProvisionedAccount | null> {
    const user = await this.prisma.user.findFirst({
      where: { portalIdentity: { provider: PROVIDER, portalId } },
      include: { membership: true },
    });
    return user ? toAccount(user) : null;
  }

  async createNormalUser(input: {
    identity: NormalizedPortalIdentity;
    role: "MEMBER";
    membershipTier: "NORMAL";
  }): Promise<ProvisionedAccount> {
    try {
      const user = await this.prisma.$transaction(async (tx) =>
        tx.user.create({
          data: {
            role: input.role,
            portalIdentity: { create: portalIdentityData(input.identity) },
            membership: { create: { tier: input.membershipTier, expectedGraduationAt: input.identity.expectedGraduationAt } },
            wallet: { create: { balance: 0 } },
          },
          include: { membership: true },
        }),
      );
      return toAccount(user);
    } catch (error) {
      // Two Portal callbacks can race before either sees the identity. The
      // unique provider/portalId constraint makes the loser converge on the
      // account created by the winner instead of surfacing a 500.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      const existing = await this.findByPortalId(input.identity.portalId);
      if (!existing) throw error;
      return existing;
    }
  }

  async syncExistingUser(input: {
    userId: string;
    identity: NormalizedPortalIdentity;
  }): Promise<ProvisionedAccount> {
    const user = await this.prisma.$transaction(async (tx) => {
      await tx.portalIdentity.upsert({
        where: { userId: input.userId },
        create: { ...portalIdentityData(input.identity), userId: input.userId },
        update: {
          provider: PROVIDER,
          portalId: input.identity.portalId,
          identifier: input.identity.identifier,
          chineseName: input.identity.chineseName,
          studentId: input.identity.studentId,
          academyRecords: jsonValue(input.identity.academyRecords),
          facultyRecords: jsonValue(input.identity.facultyRecords),
          email: input.identity.email,
          syncedAt: new Date(),
        },
      });
      const membership = await tx.membership.findUnique({ where: { userId: input.userId } });
      if (membership) {
        await tx.membership.update({
          where: { id: membership.id },
          data: {
            expectedGraduationAt: input.identity.expectedGraduationAt,
            ...(membership.tier === "PREMIUM" ? { premiumExpiresAt: null } : {}),
          },
        });
      }
      return tx.user.findUniqueOrThrow({ include: { membership: true }, where: { id: input.userId } });
    });
    return toAccount(user);
  }

  async createSession(input: {
    userId: string;
    tokenHash: string;
    csrfTokenHash: string;
    expiresAt: Date;
    userAgent?: string;
  }): Promise<void> {
    await this.prisma.authSession.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        csrfTokenHash: input.csrfTokenHash,
        expiresAt: input.expiresAt,
        lastSeenAt: new Date(),
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
      },
    });
  }

  async findSession(tokenHash: string, now: Date): Promise<{ userId: string } | null> {
    const session = await this.prisma.authSession.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true, userId: true },
    });
    if (!session) return null;
    await this.prisma.authSession.update({ where: { id: session.id }, data: { lastSeenAt: now } });
    return { userId: session.userId };
  }

  async revokeSession(tokenHash: string, now: Date): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async verifySessionCsrf(input: { tokenHash: string; csrfTokenHash: string; now: Date }): Promise<boolean> {
    const session = await this.prisma.authSession.findFirst({
      where: {
        tokenHash: input.tokenHash,
        csrfTokenHash: input.csrfTokenHash,
        revokedAt: null,
        expiresAt: { gt: input.now },
      },
      select: { id: true },
    });
    return session !== null;
  }

  async getMe(userId: string): Promise<MeResponse | null> {
    const now = new Date();
    const violationCycle = violationCyclePeriod(now);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        portalIdentity: true,
        membership: true,
        violations: {
          where: { occurredAt: { gte: violationCycle.startAt, lt: violationCycle.endAt } },
          select: { id: true, type: true },
        },
        penalties: {
          where: { startAt: { lte: now }, endAt: { gt: now } },
          select: { endAt: true },
          orderBy: { endAt: "desc" },
          take: 1,
        },
      },
    });
    if (!user) return null;
    const academicProfile = getAcademicProfile({
      academyRecords: user.portalIdentity?.academyRecords,
      facultyRecords: user.portalIdentity?.facultyRecords,
    });
    const membership = user.membership
      ? effectiveMembership({
          role: user.role,
          tier: user.membership.tier,
          premiumExpiresAt: user.membership.premiumExpiresAt,
          expectedGraduationAt: user.membership.expectedGraduationAt,
          now,
        })
      : { tier: "NORMAL" as const, expiresAt: null };

    return {
      id: user.id,
      role: user.role,
      membership: {
        tier: membership.tier,
        expiresAt: membership.expiresAt?.toISOString() ?? null,
        expectedGraduationAt: user.membership?.expectedGraduationAt?.toISOString() ?? null,
      },
      violationSummary: {
        recentCount: user.violations.length,
        noShowCount: user.violations.filter((violation) => violation.type === "NO_SHOW").length,
        lateCancelCount: user.violations.filter((violation) => violation.type === "LATE_CANCEL").length,
        activePenaltyEndsAt: user.penalties[0]?.endAt.toISOString() ?? null,
      },
      portal: {
        identifier: user.portalIdentity?.identifier ?? null,
        chineseName: user.portalIdentity?.chineseName ?? null,
        studentId: user.portalIdentity?.studentId ?? null,
        academyRecords: toRecord(user.portalIdentity?.academyRecords),
        facultyRecords: toRecord(user.portalIdentity?.facultyRecords),
        department: academicProfile.department,
        grade: academicProfile.grade,
        email: user.portalIdentity?.email ?? null,
      },
    };
  }
}
