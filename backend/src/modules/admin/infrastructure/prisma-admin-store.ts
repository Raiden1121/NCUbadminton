import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import type {
  AdminApplication,
  AdminAuditLogView,
  AdminDashboardDetailSection,
  AdminDashboardDetailsView,
  AdminDashboardView,
  AdminPenaltyDetailView,
  AdminReservationDetailView,
  AdminRole,
  AdminSessionSummaryView,
  AdminSessionDetailsView,
  AdminStore,
  AdminUserActivityView,
  AdminUserView,
} from "../application/admin-service.js";
import { effectiveMembership } from "../../membership/domain/graduation.js";
import { isAdminRole, isSuperAdminRole } from "../../auth/domain/roles.js";
import { getAcademicProfile } from "../../auth/domain/portal-identity.js";
import { COURT_SESSION_PRICING } from "../../reservations/domain/pricing.js";

type UserSummaryRecord = {
  id: string;
  role: AdminRole;
  displayName: string | null;
  portalIdentity: {
    chineseName: string | null;
    studentId: string | null;
    academyRecords?: unknown;
    facultyRecords?: unknown;
    email: string | null;
  } | null;
  membership: { tier: "NORMAL" | "PREMIUM"; premiumExpiresAt: Date | null; expectedGraduationAt: Date | null } | null;
};

function userName(user: { displayName: string | null; portalIdentity: { chineseName: string | null } | null }): string {
  return user.portalIdentity?.chineseName || user.displayName || "未命名會員";
}

function userSearchTerms(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  const compact = trimmed.replace(/[\s-]/g, "");
  return [...new Set([trimmed, compact].filter((term) => term.length > 0))];
}

function toAdminUserView(user: UserSummaryRecord, now: Date): AdminUserView {
  const academicProfile = getAcademicProfile({
    academyRecords: user.portalIdentity?.academyRecords,
    facultyRecords: user.portalIdentity?.facultyRecords,
  });
  return {
    id: user.id,
    role: user.role,
    membershipTier: user.membership && effectiveMembership({
      role: user.role,
      tier: user.membership.tier,
      premiumExpiresAt: user.membership.premiumExpiresAt,
      expectedGraduationAt: user.membership.expectedGraduationAt,
      now,
    }).tier === "PREMIUM" ? "PREMIUM" : "NORMAL",
    displayName: user.displayName,
    chineseName: user.portalIdentity?.chineseName ?? null,
    studentId: user.portalIdentity?.studentId ?? null,
    department: academicProfile.department,
    grade: academicProfile.grade,
    email: user.portalIdentity?.email ?? null,
  };
}

function toReservationDetail(row: {
  id: string;
  userId: string;
  courtSessionId: string;
  status: AdminReservationDetailView["status"];
  rank: number | null;
  waitlistPosition: number | null;
  fee: number;
  reservedAt: Date;
  cancelledAt: Date | null;
  user: { displayName: string | null; portalIdentity: { chineseName: string | null; studentId: string | null } | null };
  courtSession: { startsAt: Date; endsAt: Date };
}): AdminReservationDetailView {
  return {
    id: row.id,
    userId: row.userId,
    userName: userName(row.user),
    studentId: row.user.portalIdentity?.studentId ?? null,
    sessionId: row.courtSessionId,
    startsAt: row.courtSession.startsAt,
    endsAt: row.courtSession.endsAt,
    status: row.status,
    rank: row.rank,
    waitlistPosition: row.waitlistPosition,
    fee: row.fee,
    reservedAt: row.reservedAt,
    cancelledAt: row.cancelledAt,
  };
}

function toPenaltyDetail(row: {
  id: string;
  userId: string;
  triggerType: AdminPenaltyDetailView["type"];
  startAt: Date;
  endAt: Date;
  createdAt: Date;
  user: { displayName: string | null; portalIdentity: { chineseName: string | null; studentId: string | null } | null };
}): AdminPenaltyDetailView {
  return {
    id: row.id,
    userId: row.userId,
    userName: userName(row.user),
    studentId: row.user.portalIdentity?.studentId ?? null,
    type: row.triggerType,
    occurredAt: row.createdAt,
    startAt: row.startAt,
    endAt: row.endAt,
  };
}

function sanitizeAuditValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeAuditValue);
  if (!value || typeof value !== "object") return value;
  const blockedKeys = new Set(["portalId", "identifier", "qrToken", "qrTokenHash", "code", "codeHash", "accessToken", "refreshToken"]);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !blockedKeys.has(key)).map(([key, item]) => [key, sanitizeAuditValue(item)]));
}

function toAuditLogView(row: {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorAdminId: string | null;
  before: unknown;
  after: unknown;
  requestId: string | null;
  createdAt: Date;
  actorAdmin: { displayName: string | null; portalIdentity: { chineseName: string | null } | null } | null;
}): AdminAuditLogView {
  return {
    id: row.id,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    actorAdminId: row.actorAdminId,
    actorName: row.actorAdmin ? userName(row.actorAdmin) : null,
    before: sanitizeAuditValue(row.before),
    after: sanitizeAuditValue(row.after),
    requestId: row.requestId,
    createdAt: row.createdAt,
  };
}

export class PrismaAdminStore implements AdminStore, AdminApplication {
  constructor(private readonly prisma: PrismaClient) {}

  async changeRole(input: { actorAdminId: string; targetUserId: string; role: AdminRole }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: input.actorAdminId }, select: { role: true } });
      if (!actor || !isSuperAdminRole(actor.role)) {
        throw new AppError({ statusCode: 403, code: "SUPER_ADMIN_REQUIRED", message: "只有最高管理員可以調整管理員角色。" });
      }
      const target = await tx.user.findUnique({ where: { id: input.targetUserId }, select: { id: true, role: true } });
      if (!target) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到目標會員。" });
      if (target.role === input.role) return;
      if (isAdminRole(target.role) && !isAdminRole(input.role)) {
        const adminCount = await tx.user.count({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } });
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

  async resetPenalty(input: { penaltyId: string; actorAdminId: string; reason: string }): Promise<void> {
    const reason = input.reason.trim();
    if (!reason) throw new AppError({ statusCode: 400, code: "PENALTY_RESET_REASON_REQUIRED", message: "重置 Penalty 需要填寫原因。" });

    await this.prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: input.actorAdminId }, select: { role: true } });
      if (!actor || !isAdminRole(actor.role)) {
        throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以重置 Penalty。" });
      }

      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Penalty" WHERE "id" = CAST(${input.penaltyId} AS uuid) FOR UPDATE`);
      const penalty = await tx.penalty.findUnique({ where: { id: input.penaltyId } });
      if (!penalty) throw new AppError({ statusCode: 404, code: "PENALTY_NOT_FOUND", message: "找不到 Penalty。" });

      const now = new Date();
      if (penalty.startAt > now || penalty.endAt <= now) {
        throw new AppError({ statusCode: 409, code: "PENALTY_NOT_ACTIVE", message: "這筆 Penalty 目前不是有效處分。" });
      }

      await tx.penalty.update({ where: { id: penalty.id }, data: { endAt: now } });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "PENALTY_RESET",
          entityType: "Penalty",
          entityId: penalty.id,
          before: {
            userId: penalty.userId,
            triggerType: penalty.triggerType,
            startAt: penalty.startAt.toISOString(),
            endAt: penalty.endAt.toISOString(),
          },
          after: { endAt: now.toISOString(), reason },
        },
      });
    });
  }

  async getDashboard(input: { viewerAdminId?: string } = {}): Promise<AdminDashboardView> {
    const now = new Date();
    const [totalUsers, admins, premium, openSessions, upcomingSessions, confirmed, waitlisted, activePenalties, pendingOutboxJobs] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }),
      this.prisma.user.count({ where: { OR: [{ role: { in: ["ADMIN", "SUPER_ADMIN"] } }, { membership: { is: { tier: "PREMIUM" } } }] } }),
      this.prisma.courtSession.count({ where: { status: "OPEN", startsAt: { gte: now } } }),
      this.prisma.courtSession.count({ where: { status: "OPEN", startsAt: { gte: now } } }),
      this.prisma.reservation.count({ where: { status: "CONFIRMED" } }),
      this.prisma.reservation.count({ where: { status: "WAITLISTED" } }),
      this.prisma.penalty.count({ where: { startAt: { lte: now }, endAt: { gt: now } } }),
      this.prisma.outboxJob.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } }),
    ]);
    const courtSessionClient = this.prisma.courtSession as unknown as { findMany?: (input: unknown) => Promise<AdminDashboardView["recentSessions"]> } | undefined;
    const competitionClient = this.prisma.competition as unknown as { findMany?: (input: unknown) => Promise<AdminDashboardView["recentCompetitions"]> } | undefined;
    type DashboardCashEntry = AdminDashboardView["accounting"]["recentEntries"][number] & {
      user?: { displayName: string | null; portalIdentity: { chineseName: string | null } | null } | null;
    };
    const cashLedgerClient = this.prisma.cashLedgerEntry as unknown as { findMany?: (input: unknown) => Promise<DashboardCashEntry[]> } | undefined;
    const recentSessionRows = typeof courtSessionClient?.findMany === "function"
      ? await courtSessionClient.findMany({ where: { status: "OPEN", startsAt: { gte: now } }, orderBy: { startsAt: "asc" }, take: 5 })
      : [];
    const participationRows = input.viewerAdminId && recentSessionRows.length > 0
      ? await this.prisma.adminParticipation.findMany({
          where: {
            adminUserId: input.viewerAdminId,
            courtSessionId: { in: recentSessionRows.map((session) => session.id) },
            cancelledAt: null,
          },
          select: { courtSessionId: true },
        })
      : [];
    const participatingSessionIds = new Set(participationRows.map((participation) => participation.courtSessionId));
    const recentSessions = recentSessionRows.map((session) => ({
      id: session.id,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      courtCount: session.courtCount,
      capacity: session.capacity,
      pricing: COURT_SESSION_PRICING,
      status: session.status,
      adminParticipation: participatingSessionIds.has(session.id),
    }));
    const recentCompetitions = typeof competitionClient?.findMany === "function"
      ? await competitionClient.findMany({ where: { publishedAt: { not: null }, archivedAt: null, startsAt: { gte: now } }, orderBy: { startsAt: "asc" }, take: 5 })
      : [];
    const accountingRows = typeof cashLedgerClient?.findMany === "function"
      ? await cashLedgerClient.findMany({
          where: { status: "ACTIVE", occurredAt: { gte: new Date(0), lte: now } },
          orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
          include: { user: { select: { displayName: true, portalIdentity: { select: { chineseName: true } } } } },
        })
      : [];
    const accountingEntries = accountingRows.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      direction: entry.direction,
      amount: entry.amount,
      userId: entry.userId,
      userName: entry.user?.portalIdentity?.chineseName || entry.user?.displayName || null,
      description: entry.description,
      occurredAt: entry.occurredAt,
      operatorAdminId: entry.operatorAdminId,
      status: entry.status,
      voidedAt: entry.voidedAt,
      voidedById: entry.voidedById,
      voidReason: entry.voidReason,
      replacementOfId: entry.replacementOfId,
    }));
    const income = accountingEntries.filter((entry) => entry.direction === "INCOME").reduce((sum, entry) => sum + entry.amount, 0);
    const expense = accountingEntries.filter((entry) => entry.direction === "EXPENSE").reduce((sum, entry) => sum + entry.amount, 0);
    return {
      users: { total: totalUsers, admins, premium },
      courtSessions: { open: openSessions, upcoming: upcomingSessions },
      reservations: { confirmed, waitlisted },
      activePenalties,
      pendingOutboxJobs,
      accounting: { income, expense, balance: income - expense, recentEntries: accountingEntries.slice(0, 8) },
      recentSessions,
      recentCompetitions,
    };
  }

  async listUsers(input: { search?: string } = {}): Promise<AdminUserView[]> {
    const now = new Date();
    const searchTerms = userSearchTerms(input.search ?? "");
    const where = searchTerms.length > 0
      ? {
          OR: searchTerms.flatMap((search) => [
            { displayName: { contains: search, mode: "insensitive" as const } },
            { portalIdentity: { is: { identifier: { contains: search, mode: "insensitive" as const } } } },
            { portalIdentity: { is: { chineseName: { contains: search, mode: "insensitive" as const } } } },
            { portalIdentity: { is: { studentId: { contains: search, mode: "insensitive" as const } } } },
            { portalIdentity: { is: { email: { contains: search, mode: "insensitive" as const } } } },
          ]),
        }
      : {};
    const users = await this.prisma.user.findMany({
      where,
      include: { portalIdentity: true, membership: true },
      orderBy: { createdAt: "asc" },
      take: 50,
    });

    return users.map((user) => toAdminUserView(user, now));
  }

  async getDashboardDetails(input: { section: AdminDashboardDetailSection }): Promise<AdminDashboardDetailsView> {
    const now = new Date();
    if (input.section === "USERS") {
      return { section: input.section, users: await this.listUsers(), sessions: [], reservations: [], penalties: [] };
    }

    if (input.section === "SESSIONS") {
      const rows = await this.prisma.courtSession.findMany({
        where: { status: "OPEN", startsAt: { gte: now } },
        orderBy: { startsAt: "asc" },
        take: 200,
      });
      const sessions: AdminSessionSummaryView[] = rows.map((row) => ({
        id: row.id,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        courtCount: row.courtCount,
        capacity: row.capacity,
        pricing: COURT_SESSION_PRICING,
        status: row.status,
      }));
      return { section: input.section, users: [], sessions, reservations: [], penalties: [] };
    }

    if (input.section === "RESERVATIONS") {
      const rows = await this.prisma.reservation.findMany({
        where: { status: { in: ["CONFIRMED", "WAITLISTED"] } },
        include: {
          user: { include: { portalIdentity: { select: { chineseName: true, studentId: true } } } },
          courtSession: { select: { startsAt: true, endsAt: true } },
        },
        orderBy: [{ courtSession: { startsAt: "asc" } }, { rank: "asc" }, { reservedAt: "asc" }],
        take: 200,
      });
      return {
        section: input.section,
        users: [],
        sessions: [],
        reservations: rows.map(toReservationDetail),
        penalties: [],
      };
    }

    const rows = await this.prisma.penalty.findMany({
      where: { startAt: { lte: now }, endAt: { gt: now } },
      include: { user: { include: { portalIdentity: { select: { chineseName: true, studentId: true } } } } },
      orderBy: [{ endAt: "asc" }, { createdAt: "desc" }],
      take: 200,
    });
    return { section: input.section, users: [], sessions: [], reservations: [], penalties: rows.map(toPenaltyDetail) };
  }

  async getSessionDetails(sessionId: string): Promise<AdminSessionDetailsView> {
    const session = await this.prisma.courtSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new AppError({ statusCode: 404, code: "COURT_SESSION_NOT_FOUND", message: "找不到場次。" });

    const [reservationRows, adminRows, paymentRows, checkInRows, auditRows] = await Promise.all([
      this.prisma.reservation.findMany({
        where: { courtSessionId: sessionId },
        include: {
          user: { include: { portalIdentity: { select: { chineseName: true, studentId: true } } } },
          courtSession: { select: { startsAt: true, endsAt: true } },
        },
        orderBy: [{ rank: "asc" }, { reservedAt: "asc" }],
      }),
      this.prisma.adminParticipation.findMany({
        where: { courtSessionId: sessionId },
        include: { adminUser: { include: { portalIdentity: { select: { chineseName: true } } } } },
        orderBy: { joinedAt: "asc" },
      }),
      this.prisma.payment.findMany({
        where: { reservations: { some: { reservation: { courtSessionId: sessionId } } } },
        include: {
          user: { include: { portalIdentity: { select: { chineseName: true } } } },
          operatorAdmin: { include: { portalIdentity: { select: { chineseName: true } } } },
          reservations: { select: { reservationId: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.checkIn.findMany({
        where: { reservation: { courtSessionId: sessionId } },
        include: {
          reservation: { include: { user: { include: { portalIdentity: { select: { chineseName: true } } } } } },
          operatorAdmin: { include: { portalIdentity: { select: { chineseName: true } } } },
          payment: true,
        },
        orderBy: { checkedInAt: "desc" },
      }),
      this.prisma.auditLog.findMany({
        where: { entityType: "CourtSession", entityId: sessionId },
        include: { actorAdmin: { include: { portalIdentity: { select: { chineseName: true } } } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    return {
      session: {
        id: session.id,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        courtCount: session.courtCount,
        capacity: session.capacity,
        pricing: COURT_SESSION_PRICING,
        status: session.status,
      },
      reservations: reservationRows.map(toReservationDetail),
      adminParticipations: adminRows.map((row) => ({
        id: row.id,
        adminUserId: row.adminUserId,
        adminName: userName(row.adminUser),
        joinedAt: row.joinedAt,
        cancelledAt: row.cancelledAt,
      })),
      payments: paymentRows.map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: userName(row.user),
        reservationIds: row.reservations.map((item) => item.reservationId),
        method: row.method,
        amount: row.amount,
        tokenAmount: row.tokenAmount,
        cashAmount: row.cashAmount,
        operatorAdminId: row.operatorAdminId,
        operatorName: userName(row.operatorAdmin),
        createdAt: row.createdAt,
      })),
      checkIns: checkInRows.map((row) => ({
        id: row.id,
        reservationId: row.reservationId,
        userName: userName(row.reservation.user),
        method: row.payment?.method ?? null,
        amount: row.payment?.amount ?? 0,
        tokenAmount: row.payment?.tokenAmount ?? 0,
        cashAmount: row.payment?.cashAmount ?? 0,
        operatorAdminId: row.operatorAdminId,
        operatorName: userName(row.operatorAdmin),
        checkedInAt: row.checkedInAt,
      })),
      auditLogs: auditRows.map(toAuditLogView),
    };
  }

  async getUserActivity(userId: string): Promise<AdminUserActivityView> {
    const now = new Date();
    const [user, reservationRows, paymentRows, penaltyRows, wallet, auditRows] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        include: {
          portalIdentity: true,
          membership: true,
        },
      }),
      this.prisma.reservation.findMany({
        where: { userId },
        include: {
          user: { include: { portalIdentity: { select: { chineseName: true, studentId: true } } } },
          courtSession: { select: { startsAt: true, endsAt: true } },
        },
        orderBy: { reservedAt: "desc" },
        take: 100,
      }),
      this.prisma.payment.findMany({
        where: { userId },
        include: {
          user: { include: { portalIdentity: { select: { chineseName: true } } } },
          operatorAdmin: { include: { portalIdentity: { select: { chineseName: true } } } },
          reservations: { select: { reservationId: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.penalty.findMany({
        where: { userId },
        include: { user: { include: { portalIdentity: { select: { chineseName: true, studentId: true } } } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.wallet.findUnique({ where: { userId }, include: { transactions: { orderBy: { createdAt: "desc" }, take: 100 } } }),
      this.prisma.auditLog.findMany({
        where: { OR: [{ entityId: userId }, { actorAdminId: userId }] },
        include: { actorAdmin: { include: { portalIdentity: { select: { chineseName: true } } } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);
    if (!user) throw new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "找不到會員。" });

    const userRecord: UserSummaryRecord = {
      id: user.id,
      role: user.role,
      displayName: user.displayName,
      portalIdentity: user.portalIdentity ? {
        chineseName: user.portalIdentity.chineseName,
        studentId: user.portalIdentity.studentId,
        academyRecords: user.portalIdentity.academyRecords,
        facultyRecords: user.portalIdentity.facultyRecords,
        email: user.portalIdentity.email,
      } : null,
      membership: user.membership ? { tier: user.membership.tier, premiumExpiresAt: user.membership.premiumExpiresAt, expectedGraduationAt: user.membership.expectedGraduationAt } : null,
    };
    return {
      user: toAdminUserView(userRecord, now),
      reservations: reservationRows.map(toReservationDetail),
      payments: paymentRows.map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: userName(row.user),
        reservationIds: row.reservations.map((item) => item.reservationId),
        method: row.method,
        amount: row.amount,
        tokenAmount: row.tokenAmount,
        cashAmount: row.cashAmount,
        operatorAdminId: row.operatorAdminId,
        operatorName: userName(row.operatorAdmin),
        createdAt: row.createdAt,
      })),
      penalties: penaltyRows.map(toPenaltyDetail),
      walletTransactions: wallet?.transactions.map((row) => ({
        id: row.id,
        amount: row.amount,
        balanceBefore: row.balanceBefore,
        balanceAfter: row.balanceAfter,
        type: row.type,
        reason: row.reason,
        createdAt: row.createdAt,
      })) ?? [],
      auditLogs: auditRows.map(toAuditLogView),
    };
  }

  async getAuditLogs(input: { entityType?: string; entityId?: string; limit?: number } = {}): Promise<AdminAuditLogView[]> {
    const rows = await this.prisma.auditLog.findMany({
      where: {
        ...(input.entityType ? { entityType: input.entityType } : {}),
        ...(input.entityId ? { entityId: input.entityId } : {}),
      },
      include: { actorAdmin: { include: { portalIdentity: { select: { chineseName: true } } } } },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(input.limit ?? 100, 1), 200),
    });
    return rows.map(toAuditLogView);
  }
}
