import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { hashPremiumCode } from "../../src/modules/membership/domain/premium-code.js";
import { PrismaMembershipStore } from "../../src/modules/membership/infrastructure/prisma-membership-store.js";

describe("Prisma membership store", () => {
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
});
