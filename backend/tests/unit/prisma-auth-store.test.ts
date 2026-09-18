import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaAuthStore } from "../../src/modules/auth/infrastructure/prisma-auth-store.js";

describe("PrismaAuthStore", () => {
  it("reports an admin as Premium even when the stored membership tier is normal", async () => {
    const findUnique = vi.fn(async () => ({
      id: "admin-1",
      role: "ADMIN" as const,
      portalIdentity: null,
      membership: { tier: "NORMAL" as const, premiumExpiresAt: null, expectedGraduationAt: null },
      violations: [],
      penalties: [],
    }));
    const prisma = { user: { findUnique } } as unknown as PrismaClient;

    await expect(new PrismaAuthStore(prisma).getMe("admin-1")).resolves.toMatchObject({
      role: "ADMIN",
      membership: { tier: "PREMIUM", expiresAt: null },
    });
  });

  it("returns separate recent no-show and late-cancel counts in the current-user profile", async () => {
    const findUnique = vi.fn(async () => ({
      id: "user-1",
      role: "MEMBER" as const,
      portalIdentity: {
        identifier: "ray",
        chineseName: "陳宇睿",
        studentId: null,
        academyRecords: null,
        facultyRecords: null,
        email: "member@ncu.edu.tw",
      },
      membership: { tier: "NORMAL" as const, premiumExpiresAt: null, expectedGraduationAt: null },
      violations: [{ id: "violation-1", type: "NO_SHOW" as const }, { id: "violation-2", type: "LATE_CANCEL" as const }, { id: "violation-3", type: "LATE_CANCEL" as const }],
      penalties: [{ endAt: new Date("2026-10-02T10:00:00.000Z") }],
    }));
    const prisma = { user: { findUnique } } as unknown as PrismaClient;

    await expect(new PrismaAuthStore(prisma).getMe("user-1")).resolves.toMatchObject({
      violationSummary: {
        recentCount: 3,
        noShowCount: 1,
        lateCancelCount: 2,
        activePenaltyEndsAt: "2026-10-02T10:00:00.000Z",
      },
    });
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        violations: expect.any(Object),
        penalties: expect.any(Object),
      }),
    }));
  });
});
