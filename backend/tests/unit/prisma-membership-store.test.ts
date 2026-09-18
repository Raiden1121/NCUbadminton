import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { hashPremiumCode } from "../../src/modules/membership/domain/premium-code.js";
import { PrismaMembershipStore } from "../../src/modules/membership/infrastructure/prisma-membership-store.js";

describe("Prisma membership store", () => {
  it("reports an admin as Premium even when the stored membership tier is normal", async () => {
    const findUnique = vi.fn(async () => ({
      tier: "NORMAL" as const,
      premiumExpiresAt: null,
      expectedGraduationAt: null,
      user: { role: "SUPER_ADMIN" as const },
    }));
    const prisma = { membership: { findUnique } } as unknown as PrismaClient;

    await expect(new PrismaMembershipStore(prisma, "test-pepper").getMembership("admin-1")).resolves.toMatchObject({
      tier: "PREMIUM",
      expiresAt: null,
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { userId: "admin-1" },
      include: { user: { select: { role: true } } },
    });
  });

  it("redeems Premium without requiring Portal graduation data", async () => {
    const now = new Date("2026-09-18T00:00:00.000Z");
    const updateMembership = vi.fn(async () => undefined);
    const tx = {
      $executeRaw: vi.fn(async () => 0),
      premiumCode: {
        findUnique: vi.fn(async () => ({
          id: "code-1",
          codeHash: hashPremiumCode("NCU-PREMIUM", "test-pepper"),
          codeCiphertext: null,
          codePrefix: "NCU-PREM",
          grant: "PREMIUM_MEMBERSHIP" as const,
          status: "UNUSED" as const,
          expiresAt: new Date("2026-09-25T00:00:00.000Z"),
          createdAt: new Date("2026-09-18T00:00:00.000Z"),
          createdById: "admin-1",
          recipientUserId: null,
        })),
        update: vi.fn(async () => undefined),
      },
      user: {
        findUnique: vi.fn(async () => ({ id: "user-1", role: "MEMBER" as const })),
      },
      membership: {
        findUnique: vi.fn(async () => ({
          id: "membership-1",
          userId: "user-1",
          tier: "NORMAL" as const,
          expectedGraduationAt: null,
          premiumStartedAt: null,
          premiumExpiresAt: null,
        })),
        update: updateMembership,
      },
      premiumRedemption: { create: vi.fn(async () => undefined) },
      auditLog: { create: vi.fn(async () => undefined) },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaClient;

    await expect(new PrismaMembershipStore(prisma, "test-pepper").redeem({
      codeHash: hashPremiumCode("NCU-PREMIUM", "test-pepper"),
      userId: "user-1",
      now,
    })).resolves.toMatchObject({
      membershipTier: "PREMIUM",
      premiumExpiresAt: null,
      expectedGraduationAt: null,
    });
    expect(updateMembership).toHaveBeenCalledWith({
      where: { id: "membership-1" },
      data: { tier: "PREMIUM", premiumStartedAt: now, premiumExpiresAt: null },
    });
  });

  it("rejects an unbound legacy administrator role code", async () => {
    const now = new Date("2026-09-18T00:00:00.000Z");
    const tx = {
      $executeRaw: vi.fn(async () => 0),
      premiumCode: {
        findUnique: vi.fn(async () => ({
          id: "legacy-code",
          codeHash: hashPremiumCode("NCU-ADMIN", "test-pepper"),
          codeCiphertext: null,
          codePrefix: "NCU-ADMI",
          grant: "ADMIN_ROLE" as const,
          status: "UNUSED" as const,
          expiresAt: new Date("2026-09-25T00:00:00.000Z"),
          createdAt: new Date("2026-09-18T00:00:00.000Z"),
          createdById: "admin-1",
          recipientUserId: null,
        })),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaClient;

    await expect(new PrismaMembershipStore(prisma, "test-pepper").redeem({
      codeHash: hashPremiumCode("NCU-ADMIN", "test-pepper"),
      userId: "user-1",
      now,
    })).rejects.toMatchObject({ code: "PREMIUM_CODE_INVALID" });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it("allows the designated member to redeem a targeted administrator role code", async () => {
    const now = new Date("2026-09-18T00:00:00.000Z");
    const updateUser = vi.fn(async () => undefined);
    const tx = {
      $executeRaw: vi.fn(async () => 0),
      premiumCode: {
        findUnique: vi.fn(async () => ({
          id: "admin-code",
          codeHash: hashPremiumCode("NCU-ADMIN", "test-pepper"),
          codeCiphertext: null,
          codePrefix: "NCU-ADMI",
          grant: "ADMIN_ROLE" as const,
          status: "UNUSED" as const,
          expiresAt: new Date("2026-09-25T00:00:00.000Z"),
          createdAt: new Date("2026-09-18T00:00:00.000Z"),
          createdById: "super-admin-1",
          recipientUserId: "user-1",
        })),
        update: vi.fn(async () => undefined),
      },
      user: {
        findUnique: vi.fn(async () => ({ id: "user-1", role: "MEMBER" as const })),
        update: updateUser,
      },
      membership: {
        findUnique: vi.fn(async () => ({
          id: "membership-1",
          userId: "user-1",
          tier: "NORMAL" as const,
          expectedGraduationAt: null,
          premiumStartedAt: null,
          premiumExpiresAt: null,
        })),
        update: vi.fn(async () => undefined),
      },
      premiumRedemption: { create: vi.fn(async () => undefined) },
      auditLog: { create: vi.fn(async () => undefined) },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaClient;

    await expect(new PrismaMembershipStore(prisma, "test-pepper").redeem({
      codeHash: hashPremiumCode("NCU-ADMIN", "test-pepper"),
      userId: "user-1",
      now,
    })).resolves.toMatchObject({ membershipTier: "PREMIUM" });
    expect(updateUser).toHaveBeenCalledWith({ where: { id: "user-1" }, data: { role: "ADMIN" } });
  });

  it("rejects a targeted administrator role code for a different member", async () => {
    const tx = {
      $executeRaw: vi.fn(async () => 0),
      premiumCode: {
        findUnique: vi.fn(async () => ({
          id: "admin-code",
          codeHash: hashPremiumCode("NCU-ADMIN", "test-pepper"),
          codeCiphertext: null,
          codePrefix: "NCU-ADMI",
          grant: "ADMIN_ROLE" as const,
          status: "UNUSED" as const,
          expiresAt: new Date("2026-09-25T00:00:00.000Z"),
          createdAt: new Date("2026-09-18T00:00:00.000Z"),
          createdById: "super-admin-1",
          recipientUserId: "designated-member",
        })),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaClient;

    await expect(new PrismaMembershipStore(prisma, "test-pepper").redeem({
      codeHash: hashPremiumCode("NCU-ADMIN", "test-pepper"),
      userId: "different-member",
      now: new Date("2026-09-18T00:00:00.000Z"),
    })).rejects.toMatchObject({ code: "PREMIUM_CODE_INVALID" });
  });

  it("filters administrator role codes from a normal admin list", async () => {
    let query: unknown;
    const prisma = {
      premiumCode: {
        findMany: vi.fn(async (input: unknown) => {
          query = input;
          return [];
        }),
      },
    } as unknown as PrismaClient;

    await new PrismaMembershipStore(prisma, "test-pepper").listCodes({ viewerRole: "ADMIN" });

    expect(query).toMatchObject({ where: { grant: "PREMIUM_MEMBERSHIP" } });
  });
});
