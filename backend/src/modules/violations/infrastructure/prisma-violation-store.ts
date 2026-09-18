import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import {
  buildPenaltyPeriod,
  isLateCancellation,
  penaltyThresholdFor,
  violationCyclePeriod,
  shouldStartPenalty,
} from "../domain/penalty.js";
import type { NoShowJobStore } from "../application/no-show-job.js";
import { createImportantNotificationInTransaction } from "../../notifications/infrastructure/prisma-notification-events.js";
import { isAdminRole } from "../../auth/domain/roles.js";

const ACTIVE_RESERVATION_STATUSES = ["CONFIRMED", "WAITLISTED"] as const;

type ViolationResult = { changed: boolean; penaltyCreated: boolean };

async function lockReservation(tx: Prisma.TransactionClient, reservationId: string): Promise<void> {
  await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Reservation" WHERE "id" = CAST(${reservationId} AS uuid) FOR UPDATE`);
}

export class PrismaViolationStore implements NoShowJobStore {
  constructor(private readonly prisma: PrismaClient) {}

  async findEligibleNoShows(input: { before: Date }): Promise<Array<{ reservationId: string; endsAt: Date }>> {
    const reservations = await this.prisma.reservation.findMany({
      where: {
        status: "CONFIRMED",
        user: { role: "MEMBER" },
        courtSession: { endsAt: { lte: input.before } },
      },
      select: { id: true, courtSession: { select: { endsAt: true } } },
      orderBy: { courtSession: { endsAt: "asc" } },
    });
    return reservations.map((reservation) => ({ reservationId: reservation.id, endsAt: reservation.courtSession.endsAt }));
  }

  async markNoShow(input: { reservationId: string; now: Date }): Promise<ViolationResult> {
    return this.prisma.$transaction((tx) => this.markViolation(tx, {
      reservationId: input.reservationId,
      now: input.now,
      type: "NO_SHOW",
      nextStatus: "NO_SHOW",
    }));
  }

  async recordLateCancellation(input: { reservationId: string; now: Date }): Promise<ViolationResult> {
    return this.prisma.$transaction((tx) => this.recordLateCancellationInTransaction(tx, input));
  }

  async recordLateCancellationInTransaction(tx: Prisma.TransactionClient, input: { reservationId: string; now: Date }): Promise<ViolationResult> {
    await lockReservation(tx, input.reservationId);
    const reservation = await tx.reservation.findUnique({
      where: { id: input.reservationId },
      include: {
        courtSession: { select: { startsAt: true } },
        user: { select: { role: true } },
      },
    });
    if (!reservation || isAdminRole(reservation.user.role) || !ACTIVE_RESERVATION_STATUSES.includes(reservation.status as typeof ACTIVE_RESERVATION_STATUSES[number])) {
      return { changed: false, penaltyCreated: false };
    }
    if (!isLateCancellation({ now: input.now, startsAt: reservation.courtSession.startsAt, cutoffMinutes: 60 })) {
      return { changed: false, penaltyCreated: false };
    }
    return this.markViolation(tx, {
      reservationId: input.reservationId,
      now: input.now,
      type: "LATE_CANCEL",
      nextStatus: reservation.status === "CONFIRMED" ? "CONFIRMED" : "WAITLISTED",
    });
  }

  private async markViolation(
    tx: Prisma.TransactionClient,
    input: { reservationId: string; now: Date; type: "NO_SHOW" | "LATE_CANCEL"; nextStatus: "NO_SHOW" | "CONFIRMED" | "WAITLISTED" },
  ): Promise<ViolationResult> {
    await lockReservation(tx, input.reservationId);
    const reservation = await tx.reservation.findUnique({
      where: { id: input.reservationId },
      include: { user: { select: { role: true } } },
    });
    if (!reservation) throw new AppError({ statusCode: 404, code: "RESERVATION_NOT_FOUND", message: "找不到預約。" });
    if (isAdminRole(reservation.user.role)) return { changed: false, penaltyCreated: false };
    if (input.type === "NO_SHOW" && reservation.status !== "CONFIRMED") return { changed: false, penaltyCreated: false };
    if (input.type === "LATE_CANCEL" && !ACTIVE_RESERVATION_STATUSES.includes(reservation.status as typeof ACTIVE_RESERVATION_STATUSES[number])) {
      return { changed: false, penaltyCreated: false };
    }
    const existingViolation = await tx.violation.findUnique({ where: { reservationId: input.reservationId } });
    if (existingViolation) return { changed: false, penaltyCreated: false };

    if (input.nextStatus === "NO_SHOW") {
      await tx.reservation.update({ where: { id: input.reservationId }, data: { status: "NO_SHOW", noShowAt: input.now } });
    }
    await tx.violation.create({
      data: {
        userId: reservation.userId,
        reservationId: reservation.id,
        type: input.type,
        occurredAt: input.now,
      },
    });

    const cycle = violationCyclePeriod(input.now);
    const recentViolations = await tx.violation.count({
      where: {
        userId: reservation.userId,
        type: input.type,
        occurredAt: { gte: cycle.startAt, lt: cycle.endAt },
      },
    });
    const lateCancellationWarning = input.type === "LATE_CANCEL"
      ? async () => createImportantNotificationInTransaction(tx, {
          userId: reservation.userId,
          title: "Late Cancel 違規提醒",
          body: `你在開場前 1 小時內取消，已記錄 1 次 Late Cancel 違規。本期累計 ${recentViolations} 次。`,
        })
      : async () => undefined;
    if (!shouldStartPenalty(recentViolations, penaltyThresholdFor(input.type))) {
      await lateCancellationWarning();
      return { changed: true, penaltyCreated: false };
    }

    const activePenalty = await tx.penalty.findFirst({
      where: { userId: reservation.userId, startAt: { lte: input.now }, endAt: { gt: input.now } },
    });
    if (activePenalty) {
      await lateCancellationWarning();
      return { changed: true, penaltyCreated: false };
    }

    const period = buildPenaltyPeriod({ now: input.now });
    await tx.penalty.create({
      data: { userId: reservation.userId, startAt: period.startAt, endAt: period.endAt, triggerType: input.type },
    });
    await createImportantNotificationInTransaction(tx, {
      userId: reservation.userId,
      title: "Penalty 已啟用",
      body: input.type === "LATE_CANCEL"
        ? `你在開場前 1 小時內取消，已記錄 1 次 Late Cancel 違規；本期已達門檻，Penalty 將持續至 ${period.endAt.toISOString()}。`
        : `你在本期的 No-show 違規已達門檻，Penalty 將持續至 ${period.endAt.toISOString()}。`,
    });
    return { changed: true, penaltyCreated: true };
  }
}
