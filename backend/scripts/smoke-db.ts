import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { loadRootEnv } from "../src/lib/load-env.js";
import { createMembershipApplication } from "../src/modules/membership/application/membership-service.js";
import { PrismaMembershipStore } from "../src/modules/membership/infrastructure/prisma-membership-store.js";
import { PrismaReservationStore } from "../src/modules/reservations/infrastructure/prisma-reservation-store.js";
import { PrismaViolationStore } from "../src/modules/violations/infrastructure/prisma-violation-store.js";
import { createWalletApplication } from "../src/modules/wallet/application/wallet-service.js";
import { PrismaWalletStore } from "../src/modules/wallet/infrastructure/prisma-wallet-store.js";
import { createCheckInApplication } from "../src/modules/check-in/application/check-in-service.js";
import { PrismaCheckInStore } from "../src/modules/check-in/infrastructure/prisma-check-in-store.js";

loadRootEnv();

const prisma = new PrismaClient();
const sessionPepper = process.env.SESSION_TOKEN_PEPPER ?? "local-development-session-pepper";
const codePepper = process.env.PREMIUM_CODE_PEPPER ?? sessionPepper;
const qrPepper = process.env.QR_TOKEN_PEPPER ?? sessionPepper;
const suffix = randomUUID();
const portalId = BigInt(Date.now()) + BigInt(Math.floor(Math.random() * 1000));
let adminId = "";
let memberId = "";
let sessionId = "";
let codeId = "";

try {
  const users = await prisma.$transaction(async (tx) => {
    const admin = await tx.user.create({
      data: {
        role: "SUPER_ADMIN",
        portalIdentity: { create: { portalId, identifier: `smoke-admin-${suffix}`, chineseName: "Smoke Admin", email: `smoke-admin-${suffix}@example.test`, syncedAt: new Date() } },
        membership: { create: { tier: "NORMAL" } },
        wallet: { create: { balance: 0 } },
      },
    });
    const member = await tx.user.create({
      data: {
        role: "MEMBER",
        portalIdentity: { create: { portalId: portalId + 1n, identifier: `smoke-member-${suffix}`, chineseName: "Smoke Member", email: `smoke-member-${suffix}@example.test`, syncedAt: new Date() } },
        membership: { create: { tier: "NORMAL", expectedGraduationAt: new Date("2030-06-30T00:00:00.000Z") } },
        wallet: { create: { balance: 0 } },
      },
    });
    return { admin, member };
  });
  adminId = users.admin.id;
  memberId = users.member.id;

  const membershipStore = new PrismaMembershipStore(prisma, codePepper);
  const memberships = createMembershipApplication({ store: membershipStore, pepper: codePepper, now: () => new Date() });
  const code = await memberships.createCode({ createdById: adminId, grant: "PREMIUM_MEMBERSHIP" });
  codeId = code.id;
  const premium = await memberships.redeem({ userId: memberId, code: code.code });

  const violations = new PrismaViolationStore(prisma);
  const reservations = new PrismaReservationStore(prisma, qrPepper, violations);
  const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
  startsAt.setUTCMinutes(0, 0, 0);
  const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);
  const createdSession = await reservations.createSession({
    startsAt,
    endsAt,
    courtCount: 2,
  });
  sessionId = createdSession.id;
  const booked = await reservations.reserve({ userId: memberId, courtSessionId: sessionId });
  await reservations.joinAdminParticipation({ courtSessionId: sessionId, adminUserId: adminId });
  await reservations.cancelAdminParticipation({ courtSessionId: sessionId, adminUserId: adminId });

  const wallet = createWalletApplication({ store: new PrismaWalletStore(prisma) });
  const topUpInput = { userId: memberId, operatorAdminId: adminId, amount: 100, reason: "smoke", idempotencyKey: `smoke-topup-${suffix}` };
  const [toppedUp, topUpRetry] = await Promise.all([wallet.topUp(topUpInput), wallet.topUp(topUpInput)]);
  const checkIn = createCheckInApplication({ store: new PrismaCheckInStore(prisma), pepper: qrPepper });
  const checkInInput = { qrToken: booked.qrToken!, adminUserId: adminId, idempotencyKey: `smoke-check-in-${suffix}` };
  const [checkedIn, retry] = await Promise.all([checkIn.checkIn(checkInInput), checkIn.checkIn(checkInInput)]);

  console.log(JSON.stringify({
    premiumTier: (await memberships.getMembership(memberId)).tier,
    premiumExpiresAt: premium.expiresAt?.toISOString() ?? null,
    reservationStatus: booked.status,
    walletBalance: toppedUp.balance,
    topUpRetryBalance: topUpRetry.balance,
    paymentMethod: checkedIn.method,
    tokenAmount: checkedIn.tokenAmount,
    adminParticipationCapacityFlow: true,
    retryCheckInIdsEqual: JSON.stringify(checkedIn.checkInIds) === JSON.stringify(retry.checkInIds),
  }));
} finally {
  if (memberId || adminId) {
    const reservationIds = (await prisma.reservation.findMany({ where: { userId: { in: [memberId, adminId].filter(Boolean) } }, select: { id: true, bookingGroupId: true } }));
    const groupIds = reservationIds.map((row) => row.bookingGroupId);
    const paymentIds = (await prisma.payment.findMany({ where: { bookingGroupId: { in: groupIds } }, select: { id: true } })).map((row) => row.id);
    if (reservationIds.length) await prisma.checkIn.deleteMany({ where: { reservationId: { in: reservationIds.map((row) => row.id) } } });
    if (paymentIds.length) await prisma.paymentReservation.deleteMany({ where: { paymentId: { in: paymentIds } } });
    if (paymentIds.length) await prisma.payment.deleteMany({ where: { id: { in: paymentIds } } });
    if (reservationIds.length) await prisma.reservation.deleteMany({ where: { id: { in: reservationIds.map((row) => row.id) } } });
    if (groupIds.length) await prisma.bookingGroup.deleteMany({ where: { id: { in: groupIds } } });
    await prisma.adminParticipation.deleteMany({ where: { adminUserId: { in: [memberId, adminId].filter(Boolean) } } });
    if (sessionId) await prisma.courtSession.delete({ where: { id: sessionId } }).catch(() => undefined);
    const wallets = await prisma.wallet.findMany({ where: { userId: { in: [memberId, adminId].filter(Boolean) } }, select: { id: true } });
    if (wallets.length) await prisma.walletTransaction.deleteMany({ where: { walletId: { in: wallets.map((row) => row.id) } } });
    await prisma.cashLedgerEntry.deleteMany({ where: { OR: [{ userId: { in: [memberId, adminId].filter(Boolean) } }, { operatorAdminId: { in: [memberId, adminId].filter(Boolean) } }] } });
    const notifications = await prisma.notificationRecipient.findMany({ where: { userId: { in: [memberId, adminId].filter(Boolean) } }, select: { notificationId: true } });
    const notificationIds = notifications.map((row) => row.notificationId);
    if (notificationIds.length) await prisma.outboxJob.deleteMany({ where: { idempotencyKey: { in: notificationIds.map((id) => `notification-email:${id}`) } } });
    if (notificationIds.length) await prisma.notification.deleteMany({ where: { id: { in: notificationIds } } });
    if (codeId) await prisma.premiumRedemption.deleteMany({ where: { premiumCodeId: codeId } });
    if (codeId) await prisma.premiumCode.delete({ where: { id: codeId } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: [memberId, adminId].filter(Boolean) } } });
  }
  await prisma.$disconnect();
}
