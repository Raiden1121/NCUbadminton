import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  createImportantNotificationInTransaction,
  queueMembershipCodeEmailInTransaction,
} from "../../src/modules/notifications/infrastructure/prisma-notification-events.js";

function createTransaction() {
  const createNotification = vi.fn(async () => ({ id: "notification-1" }));
  const createRecipient = vi.fn(async () => ({ notificationId: "notification-1", userId: "user-1" }));
  const createDelivery = vi.fn(async () => ({ id: "delivery-1" }));
  const createOutboxJob = vi.fn(async () => ({ id: "outbox-1" }));
  const tx = {
    user: { findUnique: vi.fn(async () => ({ portalIdentity: { email: "member@ncu.edu.tw" } })) },
    notification: { create: createNotification },
    notificationRecipient: { create: createRecipient },
    notificationDelivery: { create: createDelivery },
    outboxJob: { create: createOutboxJob },
  } as unknown as Prisma.TransactionClient;
  return { tx, createDelivery, createOutboxJob };
}

describe("notification event delivery policy", () => {
  it("keeps automatic important notifications in the web inbox without email delivery", async () => {
    const { tx, createDelivery, createOutboxJob } = createTransaction();

    await createImportantNotificationInTransaction(tx, {
      userId: "user-1",
      title: "候補已遞補",
      body: "你的預約已從候補名單遞補。",
    });

    expect(createDelivery).not.toHaveBeenCalled();
    expect(createOutboxJob).not.toHaveBeenCalled();
  });

  it("keeps membership-code email delivery enabled", async () => {
    const { tx, createDelivery, createOutboxJob } = createTransaction();

    await queueMembershipCodeEmailInTransaction(tx, {
      premiumCodeId: "code-1",
      userId: "user-1",
      createdById: "admin-1",
      grant: "PREMIUM_MEMBERSHIP",
    });

    expect(createDelivery).toHaveBeenCalledOnce();
    expect(createOutboxJob).toHaveBeenCalledOnce();
  });
});
