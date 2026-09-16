import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaNotificationStore } from "../../src/modules/notifications/infrastructure/prisma-notification-store.js";

describe("PrismaNotificationStore", () => {
  it("publishes an all-member notification when reservations are not selected", async () => {
    const createNotification = vi.fn(async () => ({ id: "notification-1" }));
    const createRecipients = vi.fn(async () => ({ count: 1 }));
    const createDeliveries = vi.fn(async () => ({ count: 1 }));
    const createAuditLog = vi.fn(async () => ({ id: "audit-1" }));
    const tx = {
      user: {
        findMany: vi.fn(async () => [{
          id: "user-1",
          portalIdentity: { email: null },
          membership: { tier: "NORMAL", premiumExpiresAt: null, expectedGraduationAt: null },
        }]),
      },
      notification: { create: createNotification },
      notificationRecipient: { createMany: createRecipients },
      notificationDelivery: { createMany: createDeliveries },
      outboxJob: { create: vi.fn() },
      auditLog: { create: createAuditLog },
    };
    const prisma = {
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx),
    } as unknown as PrismaClient;

    const result = await new PrismaNotificationStore(prisma).publish({
      audience: "ALL_USERS",
      title: "場次異動",
      body: "今晚場次取消。",
      important: false,
      createdById: "admin-1",
    });

    expect(result).toEqual({ id: "notification-1", recipientCount: 1 });
    expect(createRecipients).toHaveBeenCalledOnce();
    expect(createDeliveries).toHaveBeenCalledOnce();
    expect(createAuditLog).toHaveBeenCalledOnce();
  });
});
