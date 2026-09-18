import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import { createOpaqueToken, hashOpaqueToken } from "../../auth/domain/session.js";
import { rankReservationCandidates, type ReservationCandidate } from "../domain/ranking.js";
import { effectiveMembershipTier, frozenOrder, reservationStatusNotification } from "../domain/reservation-lifecycle.js";
import type {
  CourtSessionView,
  ReservationPaymentPreference,
  ReservationStore,
  ReservationView,
  SessionParticipantView,
} from "../application/reservation-service.js";
import type { PrismaViolationStore } from "../../violations/infrastructure/prisma-violation-store.js";
import { createImportantNotificationInTransaction } from "../../notifications/infrastructure/prisma-notification-events.js";
import { isAdminRole } from "../../auth/domain/roles.js";
import { decryptQrToken, encryptQrToken } from "../../check-in/domain/qr.js";
import {
  assertOneHourSession,
  calculateCourtSessionCapacity,
  calculateReservationFee,
  COURT_SESSION_PRICING,
  splitIntoHourlySlots,
} from "../domain/pricing.js";
import { participantPublicId } from "../domain/participant-identity.js";

const ACTIVE_STATUSES = ["CONFIRMED", "WAITLISTED"] as const;
const MEMBER_HISTORY_STATUSES = ["CHECKED_IN", "NO_SHOW", "CANCELLED", "SESSION_CANCELLED"] as const;
const MEMBER_RESERVATION_HISTORY_DAYS = 7;
const ONE_HOUR_MS = 60 * 60 * 1000;

function notFound(code: string, message: string): AppError {
  return new AppError({ statusCode: 404, code, message });
}

function sessionView(session: {
  id: string;
  startsAt: Date;
  endsAt: Date;
  courtCount: number;
  capacity: number;
  fee: number;
  status: "OPEN" | "CANCELLED";
}): CourtSessionView {
  return {
    id: session.id,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    courtCount: session.courtCount,
    capacity: session.capacity,
    pricing: COURT_SESSION_PRICING,
    status: session.status,
  };
}

function reservationView(
  reservation: {
    id: string;
    bookingGroupId: string;
    courtSessionId: string;
    status: ReservationView["status"];
    rank: number | null;
    waitlistPosition: number | null;
    cancelledAt: Date | null;
    fee: number;
    paymentPreference: ReservationPaymentPreference;
  },
  session: { startsAt: Date; endsAt: Date },
  qrToken?: string,
): ReservationView {
  return {
    id: reservation.id,
    bookingGroupId: reservation.bookingGroupId,
    courtSessionId: reservation.courtSessionId,
    status: reservation.status,
    rank: reservation.rank,
    waitlistPosition: reservation.waitlistPosition,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    fee: reservation.fee,
    paymentPreference: reservation.paymentPreference,
    ...(reservation.cancelledAt ? { cancelledAt: reservation.cancelledAt } : {}),
    ...(qrToken ? { qrToken } : {}),
  };
}

type Transaction = Prisma.TransactionClient;

async function lockSession(tx: Transaction, sessionId: string): Promise<void> {
  await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "CourtSession" WHERE "id" = CAST(${sessionId} AS uuid) FOR UPDATE`);
}

async function activeRows(tx: Transaction, sessionId: string, now: Date) {
  return tx.reservation.findMany({
    where: { courtSessionId: sessionId, status: { in: [...ACTIVE_STATUSES] } },
    include: {
      user: {
        select: {
          id: true,
          role: true,
          membership: { select: { tier: true, premiumExpiresAt: true, expectedGraduationAt: true } },
          penalties: {
            where: { startAt: { lte: now }, endAt: { gt: now } },
            select: { id: true },
          },
        },
      },
    },
    orderBy: [{ rank: "asc" }, { reservedAt: "asc" }, { id: "asc" }],
  });
}

async function activeAdminParticipationCount(tx: Transaction, sessionId: string): Promise<number> {
  return tx.adminParticipation.count({ where: { courtSessionId: sessionId, cancelledAt: null } });
}

function candidateFromRow(row: Awaited<ReturnType<typeof activeRows>>[number], now: Date): ReservationCandidate {
  return {
    id: row.id,
    membershipTier: effectiveMembershipTier({
      role: row.user.role,
      tier: row.user.membership?.tier ?? "NORMAL",
      premiumExpiresAt: row.user.membership?.premiumExpiresAt ?? null,
      expectedGraduationAt: row.user.membership?.expectedGraduationAt ?? null,
      now,
    }),
    hasActivePenalty: row.user.penalties.length > 0,
    isAdmin: isAdminRole(row.user.role),
    reservedAt: row.reservedAt,
  };
}

async function recalculate(
  tx: Transaction,
  session: { id: string; capacity: number; rankingLockedAt: Date | null },
  rows: Awaited<ReturnType<typeof activeRows>>,
  now: Date,
  existingOrder?: string[],
  adminParticipationCount = 0,
  existingReservationIds?: ReadonlySet<string>,
): Promise<void> {
  const memberCapacity = Math.max(0, session.capacity - adminParticipationCount);
  const ranked = rankReservationCandidates(
    rows.map((row) => candidateFromRow(row, now)),
    {
      capacity: memberCapacity,
      isLocked: session.rankingLockedAt !== null,
      ...(session.rankingLockedAt !== null ? { existingOrder: existingOrder ?? frozenOrder(rows) } : {}),
    },
  );

  for (const item of ranked) {
    const row = rows.find((candidate) => candidate.id === item.id);
    if (!row) throw new Error(`Ranked reservation ${item.id} was not loaded`);
    await tx.reservation.update({
      where: { id: row.id },
      data: {
        rank: item.rank,
        status: item.status,
        waitlistPosition: item.waitlistPosition,
        ...(session.rankingLockedAt !== null ? { lockedRank: row.lockedRank ?? item.rank } : { lockedRank: null }),
      },
    });
    const notification = reservationStatusNotification({
      previousStatus: row.status,
      nextStatus: item.status,
      isExistingReservation: existingReservationIds ? existingReservationIds.has(row.id) : true,
    });
    if (notification) {
      await createImportantNotificationInTransaction(tx, {
        userId: row.userId,
        title: notification.title,
        body: notification.body.replace("候補。", item.waitlistPosition ? `候補第 ${item.waitlistPosition} 位。` : "候補。"),
      });
    }
  }
}

async function lockIfDue<T extends { id: string; startsAt: Date; rankingLockedAt: Date | null }>(
  tx: Transaction,
  session: T,
  now: Date,
): Promise<T> {
  if (session.rankingLockedAt || session.startsAt.getTime() - now.getTime() > ONE_HOUR_MS) return session;

  const rows = await activeRows(tx, session.id, now);
  await tx.courtSession.update({
    where: { id: session.id },
    data: { rankingLockedAt: now },
  });
  await Promise.all(rows.map((row, index) => tx.reservation.update({
    where: { id: row.id },
    data: { lockedRank: index + 1 },
  })));
  return { ...session, rankingLockedAt: now };
}

export class PrismaReservationStore implements ReservationStore {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly qrPepper: string,
    private readonly violations?: PrismaViolationStore,
  ) {}

  async listSessions(input: { from?: Date; to?: Date } = {}): Promise<CourtSessionView[]> {
    const from = input.from ?? new Date();
    const sessions = await this.prisma.courtSession.findMany({
      where: {
        status: "OPEN",
        startsAt: { gte: from, ...(input.to ? { lte: input.to } : {}) },
      },
      orderBy: { startsAt: "asc" },
    });
    return sessions.map(sessionView);
  }

  async listSessionParticipants(courtSessionId: string): Promise<SessionParticipantView[]> {
    const session = await this.prisma.courtSession.findUnique({
      where: { id: courtSessionId },
      select: { id: true, startsAt: true, status: true },
    });
    if (!session || session.status !== "OPEN" || session.startsAt < new Date()) {
      throw notFound("COURT_SESSION_NOT_FOUND", "找不到可查看的場次。");
    }

    const [reservations, adminParticipations] = await Promise.all([
      this.prisma.reservation.findMany({
        where: { courtSessionId, status: { in: [...ACTIVE_STATUSES] } },
        select: {
          id: true,
          status: true,
          rank: true,
          waitlistPosition: true,
          reservedAt: true,
          user: { select: { id: true, displayName: true, portalIdentity: { select: { chineseName: true } } } },
        },
        orderBy: [{ status: "asc" }, { rank: "asc" }, { waitlistPosition: "asc" }, { reservedAt: "asc" }, { id: "asc" }],
      }),
      this.prisma.adminParticipation.findMany({
        where: { courtSessionId, cancelledAt: null },
        select: {
          id: true,
          joinedAt: true,
          adminUser: { select: { id: true, displayName: true, portalIdentity: { select: { chineseName: true } } } },
        },
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      }),
    ]);

    return [
      ...reservations.map((reservation) => ({
        id: participantPublicId(reservation.user.id, courtSessionId, this.qrPepper),
        name: reservation.user.portalIdentity?.chineseName || reservation.user.displayName || "未命名會員",
        kind: "MEMBER" as const,
        status: (reservation.status === "CONFIRMED" ? "CONFIRMED" : "WAITLISTED") as "CONFIRMED" | "WAITLISTED",
        rank: reservation.rank,
        waitlistPosition: reservation.waitlistPosition,
      })),
      ...adminParticipations.map((participation) => ({
        id: participantPublicId(participation.adminUser.id, courtSessionId, this.qrPepper),
        name: participation.adminUser.portalIdentity?.chineseName || participation.adminUser.displayName || "未命名管理員",
        kind: "ADMIN" as const,
        status: "PARTICIPATING" as const,
        rank: null,
        waitlistPosition: null,
      })),
    ];
  }

  async listMyReservations(userId: string, now = new Date()): Promise<ReservationView[]> {
    const historyCutoff = new Date(now.getTime() - MEMBER_RESERVATION_HISTORY_DAYS * 24 * 60 * 60 * 1000);
    return this.prisma.$transaction(async (tx) => {
      const reservations = await tx.reservation.findMany({
        where: {
          userId,
          memberHiddenAt: null,
          courtSession: { endsAt: { gte: historyCutoff } },
        },
        include: { courtSession: true, bookingGroup: true },
        orderBy: { reservedAt: "desc" },
      });
      const views: ReservationView[] = [];
      const qrTokensByBookingGroup = new Map<string, string>();
      for (const reservation of reservations) {
        let qrToken: string | undefined;
        if (ACTIVE_STATUSES.includes(reservation.status as typeof ACTIVE_STATUSES[number])) {
          qrToken = qrTokensByBookingGroup.get(reservation.bookingGroup.id);
          if (!qrToken && reservation.bookingGroup.qrTokenCiphertext) {
            try {
              qrToken = decryptQrToken(reservation.bookingGroup.qrTokenCiphertext, this.qrPepper);
            } catch {
              qrToken = undefined;
            }
          }
          if (!qrToken) {
            qrToken = createOpaqueToken();
            await tx.bookingGroup.update({
              where: { id: reservation.bookingGroup.id },
              data: {
                qrTokenHash: hashOpaqueToken(qrToken, this.qrPepper),
                qrTokenCiphertext: encryptQrToken(qrToken, this.qrPepper),
              },
            });
          }
          qrTokensByBookingGroup.set(reservation.bookingGroup.id, qrToken);
        }
        views.push(reservationView({ ...reservation, paymentPreference: reservation.bookingGroup.paymentPreference }, reservation.courtSession, qrToken));
      }
      return views;
    });
  }

  async hideMyReservation(userId: string, reservationId: string): Promise<void> {
    const result = await this.prisma.reservation.updateMany({
      where: {
        id: reservationId,
        userId,
        memberHiddenAt: null,
        status: { in: [...MEMBER_HISTORY_STATUSES] },
      },
      data: { memberHiddenAt: new Date() },
    });
    if (result.count !== 1) throw notFound("RESERVATION_HISTORY_NOT_FOUND", "找不到可刪除的預約紀錄。");
  }

  async createSession(input: {
    startsAt: Date;
    endsAt: Date;
    courtCount: number;
    actorAdminId?: string;
  }): Promise<CourtSessionView> {
    assertOneHourSession({ startsAt: input.startsAt, endsAt: input.endsAt });
    const [session] = await this.createSessions(input);
    if (!session) throw new Error("Expected one hourly court session to be created");
    return session;
  }

  async createSessions(input: {
    startsAt: Date;
    endsAt: Date;
    courtCount: number;
    actorAdminId?: string;
  }): Promise<CourtSessionView[]> {
    const slots = splitIntoHourlySlots({ startsAt: input.startsAt, endsAt: input.endsAt });
    const capacity = calculateCourtSessionCapacity(input.courtCount);
    return this.prisma.$transaction(async (tx) => {
      const sessions: CourtSessionView[] = [];
      for (const slot of slots) {
        const session = await tx.courtSession.create({ data: { startsAt: slot.startsAt, endsAt: slot.endsAt, courtCount: input.courtCount, capacity, fee: 0 } });
        if (input.actorAdminId) {
          await tx.auditLog.create({ data: { actorAdminId: input.actorAdminId, action: "COURT_SESSION_CREATE", entityType: "CourtSession", entityId: session.id, after: { startsAt: session.startsAt.toISOString(), endsAt: session.endsAt.toISOString(), courtCount: session.courtCount, capacity: session.capacity, pricing: { normalHourlyFee: COURT_SESSION_PRICING.normalHourlyFee, premiumHourlyFee: COURT_SESSION_PRICING.premiumHourlyFee } } } });
        }
        sessions.push(sessionView(session));
      }
      return sessions;
    });
  }

  async reserve(input: { userId: string; courtSessionId: string; paymentPreference: ReservationPaymentPreference }): Promise<ReservationView> {
    return this.prisma.$transaction(async (tx) => {
      await lockSession(tx, input.courtSessionId);
      const loadedSession = await tx.courtSession.findUnique({ where: { id: input.courtSessionId } });
      if (!loadedSession) throw notFound("COURT_SESSION_NOT_FOUND", "找不到場次。");
      let session = loadedSession;
      if (session.status !== "OPEN") {
        throw new AppError({ statusCode: 409, code: "SESSION_NOT_OPEN", message: "這個場次目前無法預約。" });
      }

      const now = new Date();
      const priorRows = await activeRows(tx, session.id, now);
      if (priorRows.some((row) => row.userId === input.userId)) {
        throw new AppError({ statusCode: 409, code: "RESERVATION_ALREADY_EXISTS", message: "你已經在這個場次的預約名單中。" });
      }

      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: {
          id: true,
          role: true,
          membership: { select: { tier: true, premiumExpiresAt: true, expectedGraduationAt: true } },
          penalties: { where: { startAt: { lte: now }, endAt: { gt: now } }, select: { id: true } },
        },
      });
      if (!user) throw notFound("USER_NOT_FOUND", "找不到會員帳號。");
      if (isAdminRole(user.role)) {
        throw new AppError({ statusCode: 409, code: "ADMIN_PARTICIPATION_REQUIRED", message: "管理員請使用場次參與功能，不建立一般會員預約。" });
      }

      session = await lockIfDue(tx, session, now);
      const membershipTier = effectiveMembershipTier({
        role: user.role,
        tier: user.membership?.tier ?? "NORMAL",
        premiumExpiresAt: user.membership?.premiumExpiresAt ?? null,
        expectedGraduationAt: user.membership?.expectedGraduationAt ?? null,
        now,
      });
      const reservationFee = calculateReservationFee({
        membershipTier,
        isAdmin: false,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
      });
      const qrToken = createOpaqueToken();
      const bookingGroup = await tx.bookingGroup.create({
        data: {
          userId: input.userId,
          qrTokenHash: hashOpaqueToken(qrToken, this.qrPepper),
          qrTokenCiphertext: encryptQrToken(qrToken, this.qrPepper),
          paymentPreference: input.paymentPreference,
        },
      });
      const created = await tx.reservation.create({
        data: {
          bookingGroupId: bookingGroup.id,
          courtSessionId: session.id,
          userId: input.userId,
          status: "WAITLISTED",
          fee: reservationFee,
        },
      });

      const rows = await activeRows(tx, session.id, now);
      const order = session.rankingLockedAt ? frozenOrder(priorRows) : undefined;
      await recalculate(
        tx,
        session,
        rows,
        now,
        order,
        await activeAdminParticipationCount(tx, session.id),
        new Set(priorRows.map((row) => row.id)),
      );
      const ranked = await tx.reservation.findUniqueOrThrow({ where: { id: created.id } });
      return reservationView({ ...ranked, paymentPreference: input.paymentPreference }, session, qrToken);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async updateSession(input: {
    courtSessionId: string;
    startsAt: Date;
    endsAt: Date;
    courtCount: number;
    actorAdminId: string;
  }): Promise<CourtSessionView> {
    assertOneHourSession({ startsAt: input.startsAt, endsAt: input.endsAt });
    const capacity = calculateCourtSessionCapacity(input.courtCount);
    return this.prisma.$transaction(async (tx) => {
      await lockSession(tx, input.courtSessionId);
      const existing = await tx.courtSession.findUnique({ where: { id: input.courtSessionId } });
      if (!existing) throw notFound("COURT_SESSION_NOT_FOUND", "找不到場次。");
      const now = new Date();
      if (existing.status !== "OPEN") throw new AppError({ statusCode: 409, code: "SESSION_NOT_OPEN", message: "取消的場次不能編輯。" });
      if (existing.startsAt <= now || input.startsAt <= now) throw new AppError({ statusCode: 409, code: "SESSION_ALREADY_STARTED", message: "已開始或已過期的場次不能編輯。" });
      if (existing.rankingLockedAt) throw new AppError({ statusCode: 409, code: "SESSION_RANKING_LOCKED", message: "排名鎖定後不能編輯場次。" });

      const activeReservationCount = await tx.reservation.count({ where: { courtSessionId: existing.id, status: { in: [...ACTIVE_STATUSES] } } });
      const activeAdminCount = await activeAdminParticipationCount(tx, existing.id);
      if (activeReservationCount > 0 || activeAdminCount > 0) {
        throw new AppError({ statusCode: 409, code: "SESSION_HAS_PARTICIPANTS", message: "已有會員或管理員加入的場次不能編輯。" });
      }

      const updated = await tx.courtSession.update({
        where: { id: existing.id },
        data: { startsAt: input.startsAt, endsAt: input.endsAt, courtCount: input.courtCount, capacity },
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.actorAdminId,
          action: "COURT_SESSION_UPDATE",
          entityType: "CourtSession",
          entityId: existing.id,
          before: { startsAt: existing.startsAt.toISOString(), endsAt: existing.endsAt.toISOString(), courtCount: existing.courtCount, capacity: existing.capacity },
          after: { startsAt: updated.startsAt.toISOString(), endsAt: updated.endsAt.toISOString(), courtCount: updated.courtCount, capacity: updated.capacity },
        },
      });
      return sessionView(updated);
    });
  }

  async cancel(input: { userId: string; reservationId: string; reason?: string }): Promise<ReservationView> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.reservation.findUnique({
        where: { id: input.reservationId },
        include: { courtSession: true, bookingGroup: true },
      });
      if (!existing || existing.userId !== input.userId) throw notFound("RESERVATION_NOT_FOUND", "找不到可取消的預約。");
      await lockSession(tx, existing.courtSessionId);
      const loadedSession = await tx.courtSession.findUniqueOrThrow({ where: { id: existing.courtSessionId } });
      if (!ACTIVE_STATUSES.includes(existing.status as typeof ACTIVE_STATUSES[number])) {
        throw new AppError({ statusCode: 409, code: "RESERVATION_NOT_ACTIVE", message: "這筆預約目前不能取消。" });
      }
      const now = new Date();
      const session = await lockIfDue(tx, loadedSession, now);
      const orderRows = await activeRows(tx, session.id, now);
      if (this.violations) await this.violations.recordLateCancellationInTransaction(tx, { reservationId: existing.id, now });
      const updated = await tx.reservation.update({
        where: { id: existing.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          ...(input.reason ? { cancellationReason: input.reason } : {}),
        },
      });
      const remaining = orderRows.filter((row) => row.id !== existing.id);
      await recalculate(tx, session, remaining, now, undefined, await activeAdminParticipationCount(tx, session.id));
      const result = await tx.reservation.findUniqueOrThrow({ where: { id: updated.id } });
      return reservationView({ ...result, paymentPreference: existing.bookingGroup.paymentPreference }, session);
    });
  }

  async joinAdminParticipation(input: { courtSessionId: string; adminUserId: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockSession(tx, input.courtSessionId);
      const session = await tx.courtSession.findUnique({ where: { id: input.courtSessionId } });
      if (!session) throw notFound("COURT_SESSION_NOT_FOUND", "找不到場次。");
      if (session.status !== "OPEN") throw new AppError({ statusCode: 409, code: "SESSION_NOT_OPEN", message: "這個場次目前無法加入執勤名單。" });

      const admin = await tx.user.findUnique({ where: { id: input.adminUserId }, select: { role: true } });
      if (!admin || !isAdminRole(admin.role)) throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以加入場次執勤名單。" });

      const existing = await tx.adminParticipation.findFirst({
        where: { courtSessionId: session.id, adminUserId: input.adminUserId },
      });
      if (existing?.cancelledAt === null) throw new AppError({ statusCode: 409, code: "ADMIN_PARTICIPATION_EXISTS", message: "管理員已加入這個場次。" });

      const now = new Date();
      const lockedSession = await lockIfDue(tx, session, now);
      const currentAdminCount = await activeAdminParticipationCount(tx, session.id);
      if (lockedSession.rankingLockedAt) {
        const confirmedMembers = await tx.reservation.count({ where: { courtSessionId: session.id, status: "CONFIRMED" } });
        if (confirmedMembers >= session.capacity - currentAdminCount) {
          throw new AppError({ statusCode: 409, code: "SESSION_CAPACITY_FULL", message: "排名鎖定後沒有可供管理員加入的名額。" });
        }
      }

      if (existing) {
        await tx.adminParticipation.update({ where: { id: existing.id }, data: { joinedAt: now, cancelledAt: null } });
      } else {
        await tx.adminParticipation.create({ data: { courtSessionId: session.id, adminUserId: input.adminUserId, joinedAt: now } });
      }
      const rows = await activeRows(tx, session.id, now);
      await recalculate(tx, lockedSession, rows, now, undefined, currentAdminCount + 1);
      await tx.auditLog.create({
        data: {
          actorAdminId: input.adminUserId,
          action: "ADMIN_PARTICIPATION_JOIN",
          entityType: "CourtSession",
          entityId: session.id,
          after: { adminUserId: input.adminUserId },
        },
      });
    });
  }

  async cancelAdminParticipation(input: { courtSessionId: string; adminUserId: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockSession(tx, input.courtSessionId);
      const session = await tx.courtSession.findUnique({ where: { id: input.courtSessionId } });
      if (!session) throw notFound("COURT_SESSION_NOT_FOUND", "找不到場次。");
      const existing = await tx.adminParticipation.findFirst({
        where: { courtSessionId: session.id, adminUserId: input.adminUserId, cancelledAt: null },
      });
      if (!existing) throw new AppError({ statusCode: 404, code: "ADMIN_PARTICIPATION_NOT_FOUND", message: "找不到管理員的場次參與紀錄。" });

      const now = new Date();
      const lockedSession = await lockIfDue(tx, session, now);
      await tx.adminParticipation.update({ where: { id: existing.id }, data: { cancelledAt: now } });
      const rows = await activeRows(tx, session.id, now);
      await recalculate(tx, lockedSession, rows, now, undefined, await activeAdminParticipationCount(tx, session.id));
      await tx.auditLog.create({
        data: {
          actorAdminId: input.adminUserId,
          action: "ADMIN_PARTICIPATION_CANCEL",
          entityType: "CourtSession",
          entityId: session.id,
          before: { adminUserId: input.adminUserId },
          after: { cancelledAt: now.toISOString() },
        },
      });
    });
  }

  async lockSession(input: { courtSessionId: string; actorAdminId?: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockSession(tx, input.courtSessionId);
      const session = await tx.courtSession.findUnique({ where: { id: input.courtSessionId } });
      if (!session) throw notFound("COURT_SESSION_NOT_FOUND", "找不到場次。");
      if (session.status !== "OPEN") throw new AppError({ statusCode: 409, code: "SESSION_NOT_OPEN", message: "這個場次目前不是開放狀態。" });
      if (session.rankingLockedAt) return;
      const now = new Date();
      const rows = await activeRows(tx, session.id, now);
      await tx.courtSession.update({ where: { id: session.id }, data: { rankingLockedAt: now } });
      await Promise.all(rows.map((row, index) => tx.reservation.update({ where: { id: row.id }, data: { lockedRank: index + 1 } })));
      if (input.actorAdminId) {
        await tx.auditLog.create({ data: { actorAdminId: input.actorAdminId, action: "COURT_SESSION_LOCK", entityType: "CourtSession", entityId: session.id, after: { rankingLockedAt: now.toISOString() } } });
      }
    });
  }

  async changeCapacity(input: { courtSessionId: string; capacity: number; actorAdminId?: string }): Promise<CourtSessionView> {
    if (!Number.isInteger(input.capacity) || input.capacity < 1) {
      throw new AppError({ statusCode: 400, code: "CAPACITY_INVALID", message: "容量必須是正整數。" });
    }
    return this.prisma.$transaction(async (tx) => {
      await lockSession(tx, input.courtSessionId);
      const session = await tx.courtSession.findUnique({ where: { id: input.courtSessionId } });
      if (!session) throw notFound("COURT_SESSION_NOT_FOUND", "找不到場次。");
      if (session.status !== "OPEN") throw new AppError({ statusCode: 409, code: "SESSION_NOT_OPEN", message: "取消的場次不能調整容量。" });
      const now = new Date();
      const lockedSession = await lockIfDue(tx, session, now);
      const adminCount = await activeAdminParticipationCount(tx, session.id);
      if (adminCount > input.capacity) {
        throw new AppError({ statusCode: 409, code: "CAPACITY_BELOW_ADMIN_PARTICIPATION", message: "容量不可低於目前參與的管理員人數。" });
      }
      const updated = await tx.courtSession.update({ where: { id: session.id }, data: { capacity: input.capacity } });
      const rows = await activeRows(tx, session.id, now);
      await recalculate(tx, { ...updated, rankingLockedAt: lockedSession.rankingLockedAt }, rows, now, undefined, adminCount);
      if (input.actorAdminId) {
        await tx.auditLog.create({ data: { actorAdminId: input.actorAdminId, action: "COURT_SESSION_CAPACITY_CHANGE", entityType: "CourtSession", entityId: session.id, before: { capacity: session.capacity }, after: { capacity: updated.capacity } } });
      }
      return sessionView(updated);
    });
  }

  async cancelSession(input: { courtSessionId: string; reason?: string; actorAdminId?: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockSession(tx, input.courtSessionId);
      const session = await tx.courtSession.findUnique({ where: { id: input.courtSessionId } });
      if (!session) throw notFound("COURT_SESSION_NOT_FOUND", "找不到場次。");
      if (session.status === "CANCELLED") return;
      const now = new Date();
      const affected = await tx.reservation.findMany({
        where: { courtSessionId: session.id, status: { in: [...ACTIVE_STATUSES] } },
        select: { userId: true },
      });
      await tx.courtSession.update({ where: { id: session.id }, data: { status: "CANCELLED", cancelledAt: now } });
      await tx.reservation.updateMany({
        where: { courtSessionId: session.id, status: { in: [...ACTIVE_STATUSES] } },
        data: { status: "SESSION_CANCELLED", cancelledAt: now, cancellationReason: input.reason ?? "場次取消" },
      });
      await tx.outboxJob.upsert({
        where: { idempotencyKey: `session-cancel:${session.id}` },
        create: {
          type: "SESSION_CANCELLATION",
          idempotencyKey: `session-cancel:${session.id}`,
          payload: { courtSessionId: session.id },
        },
        update: {},
      });
      for (const reservation of affected) {
        await createImportantNotificationInTransaction(tx, {
          userId: reservation.userId,
          title: "場次已取消",
          body: `你預約的羽球場場次已取消。${input.reason ? `原因：${input.reason}` : ""}`,
        });
      }
      if (input.actorAdminId) {
        await tx.auditLog.create({ data: { actorAdminId: input.actorAdminId, action: "COURT_SESSION_CANCEL", entityType: "CourtSession", entityId: session.id, before: { status: session.status }, after: { status: "CANCELLED", reason: input.reason ?? null } } });
      }
    });
  }

  async expirePastSessions(input: { now: Date }): Promise<{ scanned: number; changed: number }> {
    const candidates = await this.prisma.courtSession.findMany({
      where: { status: "OPEN", endsAt: { lte: input.now } },
      select: { id: true },
      orderBy: { endsAt: "asc" },
    });
    let changed = 0;
    for (const candidate of candidates) {
      const didChange = await this.prisma.$transaction(async (tx) => {
        await lockSession(tx, candidate.id);
        const session = await tx.courtSession.findUnique({ where: { id: candidate.id } });
        if (!session || session.status !== "OPEN" || session.endsAt > input.now) return false;
        const now = input.now;
        await tx.courtSession.update({ where: { id: session.id }, data: { status: "CANCELLED", cancelledAt: now } });
        await tx.reservation.updateMany({
          where: { courtSessionId: session.id, status: { in: [...ACTIVE_STATUSES] } },
          data: { status: "SESSION_CANCELLED", cancelledAt: now, cancellationReason: "場次已結束" },
        });
        await tx.auditLog.create({
          data: {
            action: "COURT_SESSION_EXPIRE",
            entityType: "CourtSession",
            entityId: session.id,
            before: { status: session.status },
            after: { status: "CANCELLED", reason: "場次已結束" },
          },
        });
        return true;
      });
      if (didChange) changed += 1;
    }
    return { scanned: candidates.length, changed };
  }
}
