import { Prisma } from "@prisma/client";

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
