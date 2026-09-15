import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaAdminStore } from "../../src/modules/admin/infrastructure/prisma-admin-store.js";

describe("Prisma admin store", () => {
  it("does not count an already-started OPEN session as open", async () => {
    const courtSessionCount = vi.fn(async (input: { where: Record<string, unknown> }) => input.where.startsAt ? 0 : 1);
    const prisma = {
      user: { count: vi.fn(async () => 0) },
      membership: { count: vi.fn(async () => 0) },
      courtSession: { count: courtSessionCount },
      reservation: { count: vi.fn(async () => 0) },
      penalty: { count: vi.fn(async () => 0) },
      outboxJob: { count: vi.fn(async () => 0) },
    } as unknown as PrismaClient;

    const dashboard = await new PrismaAdminStore(prisma).getDashboard();

    expect(dashboard.courtSessions.open).toBe(0);
    expect(courtSessionCount).toHaveBeenCalledWith({ where: { status: "OPEN", startsAt: { gte: expect.any(Date) } } });
  });

  it("returns searchable user summaries for admin operations", async () => {
    const findMany = vi.fn(async () => [{
      id: "user-1",
      role: "MEMBER" as const,
      displayName: null,
      createdAt: new Date("2026-09-15T00:00:00.000Z"),
      portalIdentity: { identifier: "ray", chineseName: "陳宇睿", studentId: null, email: null },
      membership: { tier: "NORMAL" as const },
    }]);
    const prisma = {
      user: { findMany },
    } as unknown as PrismaClient;

    await expect(new PrismaAdminStore(prisma).listUsers({ search: "ray" })).resolves.toEqual([{
      id: "user-1",
      role: "MEMBER",
      membershipTier: "NORMAL",
      displayName: null,
      portalIdentifier: "ray",
      chineseName: "陳宇睿",
      studentId: null,
      email: null,
    }]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 50, orderBy: { createdAt: "asc" } }));
  });

  it("treats an expired Premium membership as a normal membership", async () => {
    const findMany = vi.fn(async () => [{
      id: "user-2",
      role: "MEMBER" as const,
      displayName: null,
      createdAt: new Date("2026-09-15T00:00:00.000Z"),
      portalIdentity: { identifier: "expired", chineseName: "已到期", studentId: null, email: null },
      membership: { tier: "PREMIUM" as const, premiumExpiresAt: new Date("2026-01-01T00:00:00.000Z") },
    }]);
    const prisma = { user: { findMany } } as unknown as PrismaClient;

    await expect(new PrismaAdminStore(prisma).listUsers({ search: "expired" })).resolves.toEqual([expect.objectContaining({ id: "user-2", membershipTier: "NORMAL" })]);
  });
});
