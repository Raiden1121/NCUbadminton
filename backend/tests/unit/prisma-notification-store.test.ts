import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaNotificationStore } from "../../src/modules/notifications/infrastructure/prisma-notification-store.js";

describe("PrismaNotificationStore", () => {
  it("publishes an all-member notification without email by default", async () => {
    const createNotification = vi.fn(async () => ({ id: "notification-1" }));
    const createRecipients = vi.fn(async () => ({ count: 1 }));
    const createDeliveries = vi.fn(async () => ({ count: 1 }));
    const createOutboxJob = vi.fn(async () => ({ id: "outbox-1" }));
    const createAuditLog = vi.fn(async () => ({ id: "audit-1" }));
    const tx = {
      user: {
        findMany: vi.fn(async () => [{
          id: "user-1",
          role: "MEMBER",
          portalIdentity: { email: "member@ncu.edu.tw" },
          membership: { tier: "NORMAL", premiumExpiresAt: null, expectedGraduationAt: null },
        }]),
      },
      notification: { create: createNotification },
      notificationRecipient: { createMany: createRecipients },
      notificationDelivery: { createMany: createDeliveries },
      outboxJob: { create: createOutboxJob },
      auditLog: { create: createAuditLog },
    };
    const prisma = {
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx),
    } as unknown as PrismaClient;

    const result = await new PrismaNotificationStore(prisma).publish({
      audience: "ALL_USERS",
      title: "場次異動",
      body: "今晚場次取消。",
      important: true,
      sendEmail: false,
      createdById: "admin-1",
    });

    expect(result).toEqual({ id: "notification-1", recipientCount: 1 });
    expect(createRecipients).toHaveBeenCalledOnce();
    expect(createDeliveries).not.toHaveBeenCalled();
    expect(createOutboxJob).not.toHaveBeenCalled();
    expect(createAuditLog).toHaveBeenCalledOnce();
  });

  it("queues email only when the administrator requests email delivery", async () => {
    const createDeliveries = vi.fn(async () => ({ count: 1 }));
    const createOutboxJob = vi.fn(async () => ({ id: "outbox-1" }));
    const tx = {
      user: {
        findMany: vi.fn(async () => [{
          id: "user-1",
          role: "MEMBER",
          portalIdentity: { email: "member@ncu.edu.tw" },
          membership: { tier: "NORMAL", premiumExpiresAt: null, expectedGraduationAt: null },
        }]),
      },
      notification: { create: vi.fn(async () => ({ id: "notification-1" })) },
      notificationRecipient: { createMany: vi.fn(async () => ({ count: 1 })) },
      notificationDelivery: { createMany: createDeliveries },
      outboxJob: { create: createOutboxJob },
      auditLog: { create: vi.fn(async () => ({ id: "audit-1" })) },
    };
    const prisma = {
      $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>) => callback(tx),
    } as unknown as PrismaClient;

    await new PrismaNotificationStore(prisma).publish({
      audience: "ALL_USERS",
      title: "重要公告",
      body: "請留意公告內容。",
      important: false,
      sendEmail: true,
      createdById: "admin-1",
    });

    expect(createDeliveries).toHaveBeenCalledOnce();
    expect(createOutboxJob).toHaveBeenCalledOnce();
  });
});
