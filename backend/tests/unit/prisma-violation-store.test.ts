import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaViolationStore } from "../../src/modules/violations/infrastructure/prisma-violation-store.js";

describe("PrismaViolationStore", () => {
  it("creates an important warning notification for a late cancellation before the penalty threshold", async () => {
    const now = new Date("2026-09-18T10:00:00.000Z");
    const notificationCreate = vi.fn(async () => ({ id: "notification-1" }));
    const reservationFindUnique = vi.fn()
      .mockResolvedValueOnce({
        id: "reservation-1",
        status: "CONFIRMED" as const,
        courtSession: { startsAt: new Date("2026-09-18T10:30:00.000Z") },
        user: { role: "MEMBER" as const },
      })
      .mockResolvedValueOnce({
        id: "reservation-1",
        userId: "user-1",
        status: "CONFIRMED" as const,
        user: { role: "MEMBER" as const },
      });
    const tx = {
      $executeRaw: vi.fn(async () => 0),
      reservation: { findUnique: reservationFindUnique, update: vi.fn() },
      violation: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async () => undefined),
        count: vi.fn(async () => 1),
      },
      user: { findUnique: vi.fn(async () => ({ portalIdentity: { email: "member@ncu.edu.tw" } })) },
      notification: { create: notificationCreate },
      notificationRecipient: { create: vi.fn(async () => undefined) },
      notificationDelivery: { create: vi.fn(async () => undefined) },
      outboxJob: { create: vi.fn(async () => undefined) },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaClient;

    await expect(new PrismaViolationStore(prisma).recordLateCancellation({ reservationId: "reservation-1", now }))
      .resolves.toEqual({ changed: true, penaltyCreated: false });

    expect(notificationCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        title: "Late Cancel 違規提醒",
        body: expect.stringContaining("開場前 1 小時內取消"),
        important: true,
      }),
    }));
  });
});
