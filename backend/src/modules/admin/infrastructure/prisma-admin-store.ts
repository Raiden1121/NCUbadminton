import { PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import type { AdminApplication, AdminDashboardView, AdminRole, AdminStore, AdminUserView } from "../application/admin-service.js";

export class PrismaAdminStore implements AdminStore, AdminApplication {
  constructor(private readonly prisma: PrismaClient) {}

  async changeRole(input: { actorAdminId: string; targetUserId: string; role: AdminRole }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: input.targetUserId }, select: { id: true, role: true } });
      if (!target) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到目標會員。" });
      if (target.role === input.role) return;
      if (target.role === "ADMIN" && input.role === "MEMBER") {
        const adminCount = await tx.user.count({ where: { role: "ADMIN" } });
        if (adminCount <= 1) throw new AppError({ statusCode: 409, code: "LAST_ADMIN_PROTECTED", message: "平台至少需要保留一位管理員。" });
      }
      const updated = await tx.user.update({ where: { id: input.targetUserId }, data: { role: input.role }, select: { role: true } });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "USER_ROLE_CHANGE",
          entityType: "User",
          entityId: input.targetUserId,
          before: { role: target.role },
          after: { role: updated.role },
        },
      });
    });
  }

  async getDashboard(): Promise<AdminDashboardView> {
    const now = new Date();
    const [totalUsers, admins, premium, openSessions, upcomingSessions, confirmed, waitlisted, activePenalties, pendingOutboxJobs] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: "ADMIN" } }),
      this.prisma.membership.count({ where: { tier: "PREMIUM", premiumExpiresAt: { gt: now } } }),
      this.prisma.courtSession.count({ where: { status: "OPEN", startsAt: { gte: now } } }),
      this.prisma.courtSession.count({ where: { status: "OPEN", startsAt: { gte: now } } }),
      this.prisma.reservation.count({ where: { status: "CONFIRMED" } }),
      this.prisma.reservation.count({ where: { status: "WAITLISTED" } }),
      this.prisma.penalty.count({ where: { startAt: { lte: now }, endAt: { gt: now } } }),
      this.prisma.outboxJob.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } }),
    ]);
    return {
      users: { total: totalUsers, admins, premium },
      courtSessions: { open: openSessions, upcoming: upcomingSessions },
      reservations: { confirmed, waitlisted },
      activePenalties,
      pendingOutboxJobs,
    };
  }

  async listUsers(input: { search?: string } = {}): Promise<AdminUserView[]> {
    const now = new Date();
    const search = input.search?.trim();
    const where = search
      ? {
          OR: [
            { displayName: { contains: search, mode: "insensitive" as const } },
            { portalIdentity: { is: { identifier: { contains: search, mode: "insensitive" as const } } } },
            { portalIdentity: { is: { chineseName: { contains: search, mode: "insensitive" as const } } } },
            { portalIdentity: { is: { studentId: { contains: search, mode: "insensitive" as const } } } },
            { portalIdentity: { is: { email: { contains: search, mode: "insensitive" as const } } } },
          ],
        }
      : {};
    const users = await this.prisma.user.findMany({
      where,
      include: { portalIdentity: true, membership: true },
      orderBy: { createdAt: "asc" },
      take: 50,
    });

    return users.map((user) => ({
      id: user.id,
      role: user.role,
      membershipTier: user.membership?.tier === "PREMIUM" && user.membership.premiumExpiresAt !== null && user.membership.premiumExpiresAt > now
        ? "PREMIUM"
        : "NORMAL",
      displayName: user.displayName,
      portalIdentifier: user.portalIdentity?.identifier ?? null,
      chineseName: user.portalIdentity?.chineseName ?? null,
      studentId: user.portalIdentity?.studentId ?? null,
      email: user.portalIdentity?.email ?? null,
    }));
  }
}
