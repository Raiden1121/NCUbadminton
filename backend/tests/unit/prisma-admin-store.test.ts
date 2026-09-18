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

  it("only returns future OPEN sessions in the recent session list", async () => {
    const findMany = vi.fn(async () => [{
      id: "session-1",
      startsAt: new Date("2026-09-20T10:00:00.000Z"),
      endsAt: new Date("2026-09-20T12:00:00.000Z"),
      courtCount: 2,
      capacity: 16,
      status: "OPEN" as const,
    }]);
    const count = vi.fn(async () => 0);
    const prisma = {
      user: { count },
      membership: { count },
      courtSession: { count, findMany },
      reservation: { count },
      penalty: { count },
      outboxJob: { count },
    } as unknown as PrismaClient;

    const dashboard = await new PrismaAdminStore(prisma).getDashboard();

    expect(dashboard.recentSessions).toEqual([expect.objectContaining({ id: "session-1", capacity: 16, pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 } })]);
    expect(findMany).toHaveBeenCalledWith({
      where: { status: "OPEN", startsAt: { gte: expect.any(Date) } },
      orderBy: { startsAt: "asc" },
      take: 5,
    });
  });

  it("marks the current admin participation on recent sessions", async () => {
    const findMany = vi.fn(async () => [{
      id: "session-1",
      startsAt: new Date("2026-09-20T10:00:00.000Z"),
      endsAt: new Date("2026-09-20T12:00:00.000Z"),
      courtCount: 2,
      capacity: 16,
      status: "OPEN" as const,
    }]);
    const participationFindMany = vi.fn(async () => [{ courtSessionId: "session-1" }]);
    const count = vi.fn(async () => 0);
    const prisma = {
      user: { count },
      membership: { count },
      courtSession: { count, findMany },
      adminParticipation: { findMany: participationFindMany },
      reservation: { count },
      penalty: { count },
      outboxJob: { count },
    } as unknown as PrismaClient;

    const dashboard = await new PrismaAdminStore(prisma).getDashboard({ viewerAdminId: "admin-1" });

    expect(dashboard.recentSessions).toEqual([expect.objectContaining({ id: "session-1", adminParticipation: true })]);
    expect(participationFindMany).toHaveBeenCalledWith({
      where: { adminUserId: "admin-1", courtSessionId: { in: ["session-1"] }, cancelledAt: null },
      select: { courtSessionId: true },
    });
  });

  it("returns searchable user summaries for admin operations", async () => {
    const findMany = vi.fn(async () => [{
      id: "user-1",
      role: "MEMBER" as const,
      displayName: null,
      createdAt: new Date("2026-09-15T00:00:00.000Z"),
      portalIdentity: { identifier: "ray", chineseName: "陳宇睿", studentId: null, academyRecords: { grade: "三年級" }, facultyRecords: { unit: "資訊管理學系" }, email: null },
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
      chineseName: "陳宇睿",
      studentId: null,
      department: "資訊管理學系",
      grade: "三年級",
      email: null,
    }]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 50, orderBy: { createdAt: "asc" } }));
  });

  it("also searches compact forms of a formatted student ID", async () => {
    const findMany = vi.fn(async () => []);
    const prisma = { user: { findMany } } as unknown as PrismaClient;

    await new PrismaAdminStore(prisma).listUsers({ search: "113-403-537" });

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        OR: expect.arrayContaining([
          { portalIdentity: { is: { studentId: { contains: "113403537", mode: "insensitive" } } } },
          { portalIdentity: { is: { identifier: { contains: "113403537", mode: "insensitive" } } } },
        ]),
      }),
    }));
  });

  it("keeps a Premium membership active without Portal graduation expiry", async () => {
    const findMany = vi.fn(async () => [{
      id: "user-2",
      role: "MEMBER" as const,
      displayName: null,
      createdAt: new Date("2026-09-15T00:00:00.000Z"),
      portalIdentity: { identifier: "expired", chineseName: "已到期", studentId: null, email: null },
      membership: { tier: "PREMIUM" as const, premiumExpiresAt: new Date("2026-01-01T00:00:00.000Z") },
    }]);
    const prisma = { user: { findMany } } as unknown as PrismaClient;

    await expect(new PrismaAdminStore(prisma).listUsers({ search: "expired" })).resolves.toEqual([expect.objectContaining({ id: "user-2", membershipTier: "PREMIUM" })]);
  });

  it("ends an active penalty and records the reset reason without deleting the penalty", async () => {
    const penalty = {
      id: "penalty-1",
      userId: "user-1",
      triggerType: "LATE_CANCEL" as const,
      startAt: new Date("2026-09-01T00:00:00.000Z"),
      endAt: new Date("2026-10-31T23:59:59.999Z"),
      createdAt: new Date("2026-09-18T01:00:00.000Z"),
    };
    const update = vi.fn(async ({ data }: { data: { endAt: Date } }) => ({ ...penalty, ...data }));
    const auditCreate = vi.fn(async () => undefined);
    const transaction = {
      user: { findUnique: vi.fn(async () => ({ role: "ADMIN" as const })) },
      penalty: { findUnique: vi.fn(async () => penalty), update },
      auditLog: { create: auditCreate },
      $executeRaw: vi.fn(async () => undefined),
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction)),
    } as unknown as PrismaClient;

    await new PrismaAdminStore(prisma).resetPenalty({ penaltyId: "penalty-1", actorAdminId: "admin-1", reason: "已完成補課" });

    expect(update).toHaveBeenCalledWith({ where: { id: "penalty-1" }, data: { endAt: expect.any(Date) } });
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "PENALTY_RESET", entityId: "penalty-1", after: expect.objectContaining({ reason: "已完成補課" }) }),
    }));
  });
});
