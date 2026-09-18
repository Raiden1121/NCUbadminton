import { Prisma, PrismaClient } from "@prisma/client";
import type { EmailDelivery, EmailDeliveryStore } from "../application/email-worker.js";
import { decryptPremiumCode, formatMembershipCodeEmail } from "../../membership/domain/premium-code.js";

export class PrismaEmailDeliveryStore implements EmailDeliveryStore {
  constructor(private readonly prisma: PrismaClient, private readonly codePepper: string) {}

  async claimPending(): Promise<EmailDelivery[]> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.notificationDelivery.updateMany({
        where: { status: "PROCESSING", availableAt: { lte: now } },
        data: { status: "PENDING", lastError: "Delivery lease expired; retrying" },
      });
      const ids = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id"
        FROM "NotificationDelivery"
        WHERE "status" = 'PENDING' AND "availableAt" <= ${now}
        ORDER BY "availableAt" ASC, "createdAt" ASC
        LIMIT 50
        FOR UPDATE SKIP LOCKED
      `);
      if (ids.length === 0) return [];
      const leaseUntil = new Date(now.getTime() + 15 * 60 * 1000);
      await tx.notificationDelivery.updateMany({
        where: { id: { in: ids.map((row) => row.id) } },
        data: { status: "PROCESSING", attempts: { increment: 1 }, availableAt: leaseUntil },
      });
      const rows = await tx.notificationDelivery.findMany({
        where: { id: { in: ids.map((row) => row.id) } },
        include: {
          notification: true,
          user: { include: { portalIdentity: { select: { email: true } } } },
          premiumCode: { select: { codeCiphertext: true, expiresAt: true, grant: true } },
        },
        orderBy: { createdAt: "asc" },
      });
      return rows.flatMap((row) => {
        const email = row.user.portalIdentity?.email;
        if (!email) return [];
        if (!row.premiumCode) return [{ id: row.id, email, subject: row.notification.title, body: row.notification.body }];
        if (!row.premiumCode.codeCiphertext) throw new Error("Targeted membership code has no encrypted display value");
        const message = formatMembershipCodeEmail({
          code: decryptPremiumCode(row.premiumCode.codeCiphertext, this.codePepper),
          expiresAt: row.premiumCode.expiresAt ?? new Date(),
          grant: row.premiumCode.grant,
        });
        return [{ id: row.id, email, subject: message.subject, body: message.body }];
      });
    });
  }

  async complete(input: { id: string; success: boolean; error?: string }): Promise<void> {
    const now = new Date();
    const current = await this.prisma.notificationDelivery.findUnique({ where: { id: input.id }, select: { attempts: true } });
    if (!current) return;
    const retryable = !input.success && current.attempts < 8;
    await this.prisma.notificationDelivery.update({
      where: { id: input.id },
      data: input.success
        ? { status: "SENT", sentAt: now, availableAt: now, lastError: null }
        : retryable
          ? { status: "PENDING", availableAt: new Date(now.getTime() + Math.min(60 * 60 * 1000, 2 ** current.attempts * 60 * 1000)), lastError: input.error ?? "Email delivery failed" }
          : { status: "FAILED", availableAt: now, lastError: input.error ?? "Email delivery failed" },
    });
  }
}
