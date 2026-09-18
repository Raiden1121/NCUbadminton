import { Prisma } from "@prisma/client";

export type MembershipCodeEmailQueueStatus = "PENDING" | "SKIPPED_NO_EMAIL";

export async function createImportantNotificationInTransaction(
  tx: Prisma.TransactionClient,
  input: { userId: string; title: string; body: string },
): Promise<void> {
  const user = await tx.user.findUnique({
    where: { id: input.userId },
    select: { portalIdentity: { select: { email: true } } },
  });
  if (!user) return;

  const notification = await tx.notification.create({
    data: {
      audience: "INDIVIDUAL",
      title: input.title,
      body: input.body,
      important: true,
    },
  });
  await tx.notificationRecipient.create({
    data: { notificationId: notification.id, userId: input.userId },
  });
  await tx.notificationDelivery.create({
    data: {
      notificationId: notification.id,
      userId: input.userId,
      kind: "EMAIL",
      status: user.portalIdentity?.email ? "PENDING" : "SKIPPED_NO_EMAIL",
    },
  });
  if (user.portalIdentity?.email) {
    await tx.outboxJob.create({
      data: {
        type: "NOTIFICATION_EMAIL",
        idempotencyKey: `notification-email:${notification.id}`,
        payload: { notificationId: notification.id },
      },
    });
  }
}

export async function queueMembershipCodeEmailInTransaction(
  tx: Prisma.TransactionClient,
  input: { premiumCodeId: string; userId: string; createdById: string; grant: "PREMIUM_MEMBERSHIP" | "ADMIN_ROLE" | "SUPER_ADMIN_ROLE" },
): Promise<MembershipCodeEmailQueueStatus> {
  const user = await tx.user.findUnique({
    where: { id: input.userId },
    select: { portalIdentity: { select: { email: true } } },
  });
  if (!user) return "SKIPPED_NO_EMAIL";

  const hasEmail = Boolean(user.portalIdentity?.email);
  const grantLabel = input.grant === "SUPER_ADMIN_ROLE" ? "最高管理員" : input.grant === "ADMIN_ROLE" ? "管理員" : "高級會員";
  const notification = await tx.notification.create({
    data: {
      audience: "INDIVIDUAL",
      title: `${grantLabel}入會碼`,
      body: hasEmail
        ? `你的${grantLabel}入會碼已排入 Email 寄送，請於 7 天內完成兌換。`
        : `已建立你的${grantLabel}入會碼，但 Portal 尚未提供 Email，請聯絡管理員取得代碼。`,
      important: true,
      createdById: input.createdById,
    },
  });
  await tx.notificationRecipient.create({
    data: { notificationId: notification.id, userId: input.userId },
  });
  await tx.notificationDelivery.create({
    data: {
      notificationId: notification.id,
      userId: input.userId,
      premiumCodeId: input.premiumCodeId,
      kind: "EMAIL",
      status: hasEmail ? "PENDING" : "SKIPPED_NO_EMAIL",
    },
  });
  if (hasEmail) {
    await tx.outboxJob.create({
      data: {
        type: "NOTIFICATION_EMAIL",
        idempotencyKey: `membership-code-email:${input.premiumCodeId}`,
        payload: { notificationId: notification.id, premiumCodeId: input.premiumCodeId },
      },
    });
  }
  return hasEmail ? "PENDING" : "SKIPPED_NO_EMAIL";
}
