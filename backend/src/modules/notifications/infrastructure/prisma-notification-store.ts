import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import { selectNotificationRecipients, shouldQueueEmail, type NotificationAudience, type NotificationRecipientCandidate } from "../domain/notification.js";
import type { NotificationStore, NotificationView } from "../application/notification-service.js";
import { effectiveMembership } from "../../membership/domain/graduation.js";
import { decryptPremiumCode, formatMembershipCodeNotification, membershipCodeExpiresAt } from "../../membership/domain/premium-code.js";

function toView(row: {
  notification: {
    id: string;
    title: string;
    body: string;
    important: boolean;
    createdAt: Date;
    deliveries: Array<{
      premiumCode: {
        codeCiphertext: string | null;
        recipientUserId: string | null;
        grant: "PREMIUM_MEMBERSHIP" | "ADMIN_ROLE" | "SUPER_ADMIN_ROLE";
        status: "UNUSED" | "REDEEMED" | "REVOKED";
        expiresAt: Date | null;
        createdAt: Date;
      } | null;
    }>;
  };
  readAt: Date | null;
}, userId: string, codePepper: string | undefined, now: Date): NotificationView {
  const { deliveries, ...notification } = row.notification;
  const codeRecord = deliveries.find((delivery) => delivery.premiumCode?.codeCiphertext)?.premiumCode;
  if (!codePepper || !codeRecord?.codeCiphertext || codeRecord.recipientUserId !== userId) return { ...notification, readAt: row.readAt };

  const expiresAt = codeRecord.expiresAt ?? membershipCodeExpiresAt(codeRecord.createdAt);
  if (codeRecord.status !== "UNUSED") {
    const statusMessage = codeRecord.status === "REDEEMED" ? "此入會碼已兌換，無法再次使用。" : "此入會碼已撤銷，無法使用。";
    return { ...notification, body: statusMessage, readAt: row.readAt };
  }
  if (expiresAt <= now) {
    return { ...notification, body: "此入會碼已過期，請聯絡管理員取得新的入會碼。", readAt: row.readAt };
  }

  const code = decryptPremiumCode(codeRecord.codeCiphertext, codePepper);
  const membershipNotification = formatMembershipCodeNotification({ code, expiresAt, grant: codeRecord.grant });
  return { ...notification, ...membershipNotification, readAt: row.readAt };
}

function notificationCandidate(user: {
  id: string;
  role: "MEMBER" | "ADMIN" | "SUPER_ADMIN";
  portalIdentity: { email: string | null } | null;
  membership: { tier: "NORMAL" | "PREMIUM"; premiumExpiresAt: Date | null; expectedGraduationAt?: Date | null } | null;
}, sessionReserver: boolean): NotificationRecipientCandidate {
  const tier = user.membership
    ? effectiveMembership({
        role: user.role,
        tier: user.membership.tier,
      }).tier
    : "NORMAL";
  return { userId: user.id, tier, email: user.portalIdentity?.email ?? null, sessionReserver };
}

export class PrismaNotificationStore implements NotificationStore {
  constructor(private readonly prisma: PrismaClient, private readonly codePepper?: string) {}

  async listForUser(userId: string): Promise<NotificationView[]> {
    const rows = await this.prisma.notificationRecipient.findMany({
      where: { userId },
      include: {
        notification: {
          include: {
            deliveries: {
              where: { userId, premiumCodeId: { not: null } },
              include: {
                premiumCode: {
                  select: { codeCiphertext: true, recipientUserId: true, grant: true, status: true, expiresAt: true, createdAt: true },
                },
              },
            },
          },
        },
      },
      orderBy: { notification: { createdAt: "desc" } },
      take: 100,
    });
    const now = new Date();
    return rows.map((row) => toView(row, userId, this.codePepper, now));
  }

  async markRead(input: { userId: string; notificationId: string }): Promise<void> {
    const result = await this.prisma.notificationRecipient.updateMany({
      where: { userId: input.userId, notificationId: input.notificationId, readAt: null },
      data: { readAt: new Date() },
    });
    if (result.count !== 1) throw new AppError({ statusCode: 404, code: "NOTIFICATION_NOT_FOUND", message: "找不到這則通知。" });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notificationRecipient.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async deleteForUser(input: { userId: string; notificationId: string }): Promise<void> {
    const result = await this.prisma.notificationRecipient.deleteMany({
      where: { userId: input.userId, notificationId: input.notificationId },
    });
    if (result.count !== 1) throw new AppError({ statusCode: 404, code: "NOTIFICATION_NOT_FOUND", message: "找不到這則通知。" });
  }

  async deleteAllForUser(userId: string): Promise<void> {
    await this.prisma.notificationRecipient.deleteMany({ where: { userId } });
  }

  async publish(input: {
    audience: NotificationAudience;
    individualUserId?: string;
    individualUserIds?: string[];
    courtSessionId?: string;
    title: string;
    body: string;
    important: boolean;
    sendEmail: boolean;
    createdById: string;
  }): Promise<{ id: string; recipientCount: number }> {
    return this.prisma.$transaction(async (tx) => {
      const individualUserIds = input.individualUserIds ?? (input.individualUserId ? [input.individualUserId] : []);
      const users = await tx.user.findMany({
        where: input.audience === "INDIVIDUAL"
          ? { id: { in: individualUserIds } }
          : input.audience === "SESSION_RESERVERS" && input.courtSessionId
          ? { reservations: { some: { courtSessionId: input.courtSessionId, status: { in: ["CONFIRMED", "WAITLISTED"] } } } }
            : {},
        select: {
          id: true,
          role: true,
          portalIdentity: { select: { email: true } },
          membership: { select: { tier: true, premiumExpiresAt: true, expectedGraduationAt: true } },
          reservations: input.courtSessionId ? { where: { courtSessionId: input.courtSessionId }, select: { id: true } } : false,
        },
      });
      const candidates = users.map((user) => notificationCandidate(user, Boolean(user.reservations?.length)));
      const individualUserTargets = individualUserIds.length > 0 ? individualUserIds : undefined;
      const recipients = selectNotificationRecipients(input.audience, candidates, individualUserTargets);
      const notification = await tx.notification.create({
        data: {
          audience: input.audience,
          title: input.title.trim(),
          body: input.body.trim(),
          important: input.important,
          createdById: input.createdById,
        },
      });
      if (recipients.length > 0) {
        await tx.notificationRecipient.createMany({
          data: recipients.map((recipient) => ({ notificationId: notification.id, userId: recipient.userId })),
        });
        if (input.sendEmail) {
          await tx.notificationDelivery.createMany({
            data: recipients.map((recipient) => ({
              notificationId: notification.id,
              userId: recipient.userId,
              kind: "EMAIL" as const,
              status: shouldQueueEmail({ email: recipient.email }) ? "PENDING" as const : "SKIPPED_NO_EMAIL" as const,
            })),
          });
        }
      }
      if (input.sendEmail && recipients.some((recipient) => shouldQueueEmail({ email: recipient.email }))) {
        await tx.outboxJob.create({
          data: {
            type: "NOTIFICATION_EMAIL",
            idempotencyKey: `notification-email:${notification.id}`,
            payload: { notificationId: notification.id },
          },
        });
      }
      await tx.auditLog.create({
        data: {
          actorAdminId: input.createdById,
          action: "NOTIFICATION_PUBLISH",
          entityType: "Notification",
          entityId: notification.id,
          after: { audience: input.audience, recipientCount: recipients.length, important: input.important },
        },
      });
      return { id: notification.id, recipientCount: recipients.length };
    });
  }
}
