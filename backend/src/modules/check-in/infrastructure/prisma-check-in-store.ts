import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import { decideCheckInPayment } from "../../wallet/domain/payment.js";
import { isAdminRole } from "../../auth/domain/roles.js";
import { isSameBusinessDate, selectCheckInReservations } from "../domain/qr.js";
import type { CheckInResult, CheckInStore } from "../application/check-in-service.js";

function qrNotFound(): AppError {
  return new AppError({ statusCode: 404, code: "QR_NOT_FOUND", message: "找不到有效的報到 QR。" });
}

function asCheckInResult(input: {
  checkInIds: string[];
  method: "TOKEN" | "CASH" | "ADMIN_EXEMPT";
  tokenAmount: number;
  cashAmount: number;
  nextBalance: number;
}): CheckInResult {
  return input;
}

export class PrismaCheckInStore implements CheckInStore {
  constructor(private readonly prisma: PrismaClient) {}

  async checkIn(input: {
    qrTokenHash: string;
    adminUserId: string;
    reservationIds: string[];
    idempotencyKey: string;
  }): Promise<CheckInResult> {
    return this.prisma.$transaction(async (tx) => {
      const group = await tx.bookingGroup.findUnique({
        where: { qrTokenHash: input.qrTokenHash },
        select: { id: true, userId: true, paymentPreference: true },
      });
      if (!group) throw qrNotFound();

      const operator = await tx.user.findUnique({ where: { id: input.adminUserId }, select: { role: true } });
      if (!operator || !isAdminRole(operator.role)) {
        throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以執行報到。" });
      }

      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.idempotencyKey}, 0))`);
      const findExistingCheckIns = () => tx.checkIn.findMany({
        where: {
          OR: [
            { idempotencyKey: input.idempotencyKey },
            { idempotencyKey: { startsWith: `${input.idempotencyKey}:` } },
          ],
        },
        include: { payment: true },
        orderBy: { checkedInAt: "asc" },
      });
      const savedResult = async (anyExisting: Awaited<ReturnType<typeof findExistingCheckIns>>) => {
        if (anyExisting.length === 0) return null;
        if (anyExisting.some((checkIn) => checkIn.bookingGroupId !== group.id)) {
          throw new AppError({ statusCode: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "冪等請求識別碼已用於其他報到。" });
        }
        const payment = anyExisting[0]?.payment;
        const wallet = await tx.wallet.findUnique({ where: { userId: group.userId } });
        return asCheckInResult({
          checkInIds: anyExisting.map((checkIn) => checkIn.id),
          method: payment?.method ?? "ADMIN_EXEMPT",
          tokenAmount: payment?.tokenAmount ?? 0,
          cashAmount: payment?.cashAmount ?? 0,
          nextBalance: wallet?.balance ?? 0,
        });
      };
      const existingBeforeLocks = await savedResult(await findExistingCheckIns());
      if (existingBeforeLocks) return existingBeforeLocks;

      await tx.wallet.upsert({ where: { userId: group.userId }, create: { userId: group.userId, balance: 0 }, update: {} });
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Wallet" WHERE "userId" = CAST(${group.userId} AS uuid) FOR UPDATE`);
      await tx.$executeRaw(Prisma.sql`SELECT "id" FROM "Reservation" WHERE "bookingGroupId" = CAST(${group.id} AS uuid) ORDER BY "id" FOR UPDATE`);

      const existingAfterLocks = await savedResult(await findExistingCheckIns());
      if (existingAfterLocks) return existingAfterLocks;

      const reservations = await tx.reservation.findMany({
        where: { bookingGroupId: group.id },
        include: { courtSession: { select: { startsAt: true } } },
        orderBy: { id: "asc" },
      });
      const todayReservations = reservations.filter((reservation) => isSameBusinessDate(reservation.courtSession.startsAt, new Date()));
      let selected;
      try {
        selected = selectCheckInReservations(todayReservations, input.reservationIds);
      } catch {
        throw new AppError({ statusCode: 409, code: "RESERVATION_NOT_ELIGIBLE", message: "選取的預約目前無法報到。" });
      }
      if (selected.length === 0) {
        throw new AppError({ statusCode: 409, code: "NO_ELIGIBLE_RESERVATIONS", message: "這組 QR 沒有可報到的場次。" });
      }

      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: group.userId } });
      const owner = await tx.user.findUniqueOrThrow({ where: { id: group.userId }, select: { role: true } });
      const totalFee = selected.reduce((total, reservation) => total + reservation.fee, 0);
      const decision = decideCheckInPayment({
        balance: wallet.balance,
        fee: totalFee,
        isAdmin: isAdminRole(owner.role),
        paymentPreference: group.paymentPreference,
      });

      if (decision.method === "TOKEN" && decision.tokenCharge > 0) {
        await tx.wallet.update({ where: { id: wallet.id }, data: { balance: decision.nextBalance } });
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            amount: -decision.tokenCharge,
            balanceBefore: wallet.balance,
            balanceAfter: decision.nextBalance,
            type: "RESERVATION_PAYMENT",
            relatedReservationId: selected.length === 1 ? selected[0]!.id : null,
            idempotencyKey: `${input.idempotencyKey}:wallet`,
          },
        });
      }

      const payment = await tx.payment.create({
        data: {
          bookingGroupId: group.id,
          userId: group.userId,
          operatorAdminId: input.adminUserId,
          method: decision.method,
          amount: totalFee,
          tokenAmount: decision.tokenCharge,
          cashAmount: decision.cashAmount,
          idempotencyKey: input.idempotencyKey,
        },
      });
      await tx.paymentReservation.createMany({
        data: selected.map((reservation) => ({ paymentId: payment.id, reservationId: reservation.id })),
      });

      const checkIns = [] as Array<{ id: string }>;
      for (const reservation of selected) {
        const checkIn = await tx.checkIn.create({
          data: {
            reservationId: reservation.id,
            bookingGroupId: group.id,
            operatorAdminId: input.adminUserId,
            paymentId: payment.id,
            idempotencyKey: `${input.idempotencyKey}:${reservation.id}`,
          },
          select: { id: true },
        });
        checkIns.push(checkIn);
      }
      await tx.reservation.updateMany({
        where: { id: { in: selected.map((reservation) => reservation.id) } },
        data: { status: "CHECKED_IN", checkedInAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: input.adminUserId,
          action: "CHECK_IN",
          entityType: "BookingGroup",
          entityId: group.id,
          after: { reservationIds: selected.map((reservation) => reservation.id), paymentId: payment.id, method: decision.method },
        },
      });

      return asCheckInResult({
        checkInIds: checkIns.map((checkIn) => checkIn.id),
        method: decision.method,
        tokenAmount: decision.tokenCharge,
        cashAmount: decision.cashAmount,
        nextBalance: decision.nextBalance,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
