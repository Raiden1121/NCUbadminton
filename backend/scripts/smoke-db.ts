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
let emailLessMemberId = "";
let sessionIds: string[] = [];
let codeId = "";
let deletableCodeId = "";
let targetedCodeIds: string[] = [];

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
    const emailLessMember = await tx.user.create({
      data: {
        role: "MEMBER",
        portalIdentity: { create: { portalId: portalId + 2n, identifier: `smoke-member-no-email-${suffix}`, chineseName: "Smoke No Email", email: null, syncedAt: new Date() } },
        membership: { create: { tier: "NORMAL", expectedGraduationAt: new Date("2030-06-30T00:00:00.000Z") } },
        wallet: { create: { balance: 0 } },
      },
    });
    return { admin, member, emailLessMember };
  });
  adminId = users.admin.id;
  memberId = users.member.id;
  emailLessMemberId = users.emailLessMember.id;

  const membershipStore = new PrismaMembershipStore(prisma, codePepper);
  const memberships = createMembershipApplication({ store: membershipStore, pepper: codePepper, now: () => new Date() });
  const targetedCodes = await memberships.createCodes!({ createdById: adminId, grant: "PREMIUM_MEMBERSHIP", count: 2, recipientUserIds: [memberId, emailLessMemberId] });
  targetedCodeIds = targetedCodes.map((targetedCode) => targetedCode.id);
  const targetedStatuses = targetedCodes.map((targetedCode) => targetedCode.emailStatus).sort();
  if (targetedStatuses.join(",") !== "PENDING,SKIPPED_NO_EMAIL") {
    throw new Error(`Targeted membership email queue statuses were incorrect: ${targetedStatuses.join(",")}`);
  }
  const targetedDeliveries = await prisma.notificationDelivery.findMany({ where: { premiumCodeId: { in: targetedCodeIds } }, select: { premiumCodeId: true, status: true } });
  if (targetedDeliveries.length !== 2 || !targetedDeliveries.some((delivery) => delivery.status === "PENDING") || !targetedDeliveries.some((delivery) => delivery.status === "SKIPPED_NO_EMAIL")) {
    throw new Error("Targeted membership email deliveries were not persisted with the expected statuses");
  }
  const code = await memberships.createCode({ createdById: adminId, grant: "PREMIUM_MEMBERSHIP" });
  codeId = code.id;
  const deletableCode = await memberships.createCode({ createdById: adminId, grant: "PREMIUM_MEMBERSHIP" });
  deletableCodeId = deletableCode.id;
  const codeRecordsBeforeDelete = await memberships.listCodes!();
  if (codeRecordsBeforeDelete.find((record) => record.id === code.id)?.code !== code.code) {
    throw new Error("Membership code archive did not decrypt the stored code");
  }
  await memberships.deleteCode!({ codeId: deletableCode.id, actorAdminId: adminId });
  const codeRecordsAfterDelete = await memberships.listCodes!();
  if (codeRecordsAfterDelete.some((record) => record.id === deletableCode.id)) {
    throw new Error("Membership code archive did not permanently delete the unused code");
  }
  const premium = await memberships.redeem({ userId: memberId, code: code.code });

  const violations = new PrismaViolationStore(prisma);
  const reservations = new PrismaReservationStore(prisma, qrPepper, violations);
  const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
  startsAt.setUTCMinutes(0, 0, 0);
  const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);
  const createdSessions = await reservations.createSessions({
    startsAt,
    endsAt,
    courtCount: 2,
  });
  if (createdSessions.length !== 2 || createdSessions.some((session) => session.endsAt.getTime() - session.startsAt.getTime() !== 60 * 60 * 1000)) {
    throw new Error("Two-hour session was not split into two one-hour sessions");
  }
  sessionIds = createdSessions.map((session) => session.id);
  const booked = await reservations.reserve({ userId: memberId, courtSessionId: sessionIds[0]!, paymentPreference: "TOKEN" });
  await reservations.joinAdminParticipation({ courtSessionId: sessionIds[0]!, adminUserId: adminId });
  await reservations.cancelAdminParticipation({ courtSessionId: sessionIds[0]!, adminUserId: adminId });

  const wallet = createWalletApplication({ store: new PrismaWalletStore(prisma) });
  const topUpInput = { userId: memberId, operatorAdminId: adminId, amount: 100, reason: "smoke", idempotencyKey: `smoke-topup-${suffix}` };
  const [toppedUp, topUpRetry] = await Promise.all([wallet.topUp(topUpInput), wallet.topUp(topUpInput)]);
  const batchTopUpInput = { userIds: [memberId, adminId], operatorAdminId: adminId, amount: 25, reason: "smoke batch", idempotencyKey: `smoke-batch-topup-${suffix}` };
  const [batchTopUp, batchRetry] = await Promise.all([
    wallet.topUpMany!(batchTopUpInput),
    wallet.topUpMany!(batchTopUpInput),
  ]);
  if (batchTopUp.length !== 2 || batchTopUp[0]?.wallet.balance !== 125 || batchTopUp[1]?.wallet.balance !== 25) {
    throw new Error("Batch wallet top-up did not apply the same amount to every member");
  }
  if (batchRetry[0]?.wallet.balance !== 125 || batchRetry[1]?.wallet.balance !== 25) {
    throw new Error("Batch wallet top-up retry was not idempotent");
  }
  const checkIn = createCheckInApplication({ store: new PrismaCheckInStore(prisma), pepper: qrPepper });
  const checkInInput = { qrToken: booked.qrToken!, adminUserId: adminId, idempotencyKey: `smoke-check-in-${suffix}` };
  const [checkedIn, retry] = await Promise.all([checkIn.checkIn(checkInInput), checkIn.checkIn(checkInInput)]);

  console.log(JSON.stringify({
    premiumTier: (await memberships.getMembership(memberId)).tier,
    premiumExpiresAt: premium.expiresAt?.toISOString() ?? null,
    reservationStatus: booked.status,
    walletBalance: toppedUp.balance,
    topUpRetryBalance: topUpRetry.balance,
    batchWalletBalances: batchTopUp.map((result) => result.wallet.balance),
    batchRetryBalances: batchRetry.map((result) => result.wallet.balance),
    membershipCodeArchiveFlow: true,
    targetedMembershipCodeEmailFlow: true,
    targetedEmailStatuses: targetedStatuses,
    hourlySessionSplitFlow: true,
    paymentMethod: checkedIn.method,
    tokenAmount: checkedIn.tokenAmount,
    adminParticipationCapacityFlow: true,
    retryCheckInIdsEqual: JSON.stringify(checkedIn.checkInIds) === JSON.stringify(retry.checkInIds),
  }));
} finally {
  if (memberId || emailLessMemberId || adminId) {
    const testUserIds = [memberId, emailLessMemberId, adminId].filter(Boolean);
    const reservationIds = (await prisma.reservation.findMany({ where: { userId: { in: testUserIds } }, select: { id: true, bookingGroupId: true } }));
    const groupIds = reservationIds.map((row) => row.bookingGroupId);
    const paymentIds = (await prisma.payment.findMany({ where: { bookingGroupId: { in: groupIds } }, select: { id: true } })).map((row) => row.id);
    if (reservationIds.length) await prisma.checkIn.deleteMany({ where: { reservationId: { in: reservationIds.map((row) => row.id) } } });
    if (paymentIds.length) await prisma.paymentReservation.deleteMany({ where: { paymentId: { in: paymentIds } } });
    if (paymentIds.length) await prisma.payment.deleteMany({ where: { id: { in: paymentIds } } });
    if (reservationIds.length) await prisma.reservation.deleteMany({ where: { id: { in: reservationIds.map((row) => row.id) } } });
    if (groupIds.length) await prisma.bookingGroup.deleteMany({ where: { id: { in: groupIds } } });
    await prisma.adminParticipation.deleteMany({ where: { adminUserId: { in: testUserIds } } });
    if (sessionIds.length) await prisma.courtSession.deleteMany({ where: { id: { in: sessionIds } } });
    const wallets = await prisma.wallet.findMany({ where: { userId: { in: testUserIds } }, select: { id: true } });
    if (wallets.length) await prisma.walletTransaction.deleteMany({ where: { walletId: { in: wallets.map((row) => row.id) } } });
    await prisma.cashLedgerEntry.deleteMany({ where: { OR: [{ userId: { in: testUserIds } }, { operatorAdminId: { in: testUserIds } }] } });
    const notifications = await prisma.notificationRecipient.findMany({ where: { userId: { in: testUserIds } }, select: { notificationId: true } });
    const notificationIds = notifications.map((row) => row.notificationId);
    await prisma.outboxJob.deleteMany({ where: { OR: [
      ...(notificationIds.length ? [{ idempotencyKey: { in: notificationIds.map((id) => `notification-email:${id}`) } }] : []),
      ...(targetedCodeIds.length ? [{ idempotencyKey: { in: targetedCodeIds.map((id) => `membership-code-email:${id}`) } }] : []),
    ] } });
    if (notificationIds.length) await prisma.notification.deleteMany({ where: { id: { in: notificationIds } } });
    if (targetedCodeIds.length) await prisma.premiumCode.deleteMany({ where: { id: { in: targetedCodeIds } } });
    if (codeId) await prisma.premiumRedemption.deleteMany({ where: { premiumCodeId: codeId } });
    if (codeId) await prisma.premiumCode.delete({ where: { id: codeId } }).catch(() => undefined);
    if (deletableCodeId) await prisma.premiumCode.delete({ where: { id: deletableCodeId } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
  }
  await prisma.$disconnect();
}
