import { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaReservationStore } from "../../src/modules/reservations/infrastructure/prisma-reservation-store.js";
import { encryptQrToken } from "../../src/modules/check-in/domain/qr.js";

describe("Prisma reservation store session creation", () => {
  it("splits a two-hour request into two consecutive one-hour sessions", async () => {
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: `session-${create.mock.calls.length}`,
      ...data,
      status: "OPEN" as const,
    }));
    const transaction = vi.fn(async (callback: (tx: unknown) => unknown) => callback({ courtSession: { create } }));
    const prisma = {
      $transaction: transaction,
      courtSession: { create },
    } as unknown as PrismaClient;
    const store = new PrismaReservationStore(prisma, "test-qr-pepper");

    const sessions = await store.createSessions({
      startsAt: new Date("2026-09-20T10:00:00.000Z"),
      endsAt: new Date("2026-09-20T12:00:00.000Z"),
      courtCount: 2,
    });

    expect(sessions).toHaveLength(2);
    expect(sessions.map((session) => [session.startsAt.toISOString(), session.endsAt.toISOString()])).toEqual([
      ["2026-09-20T10:00:00.000Z", "2026-09-20T11:00:00.000Z"],
      ["2026-09-20T11:00:00.000Z", "2026-09-20T12:00:00.000Z"],
    ]);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls.map(([call]) => call.data)).toEqual([
      expect.objectContaining({ startsAt: new Date("2026-09-20T10:00:00.000Z"), endsAt: new Date("2026-09-20T11:00:00.000Z"), courtCount: 2, capacity: 16 }),
      expect.objectContaining({ startsAt: new Date("2026-09-20T11:00:00.000Z"), endsAt: new Date("2026-09-20T12:00:00.000Z"), courtCount: 2, capacity: 16 }),
    ]);
  });

  it("rejects editing a single session to a duration longer than one hour", async () => {
    const transaction = vi.fn();
    const prisma = { $transaction: transaction } as unknown as PrismaClient;
    const store = new PrismaReservationStore(prisma, "test-qr-pepper");

    await expect(store.updateSession({
      courtSessionId: "session-1",
      startsAt: new Date("2026-09-20T10:00:00.000Z"),
      endsAt: new Date("2026-09-20T12:00:00.000Z"),
      courtCount: 2,
      actorAdminId: "admin-1",
    })).rejects.toMatchObject({ code: "SESSION_DURATION_INVALID" });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("returns the same decrypted owner QR token on repeated reservation listings", async () => {
    const secret = "test-qr-pepper";
    const findMany = vi.fn(async () => [{
      id: "reservation-1",
      bookingGroupId: "group-1",
      courtSessionId: "session-1",
      userId: "user-1",
      status: "CONFIRMED" as const,
      rank: 1,
      waitlistPosition: null,
      lockedRank: null,
      fee: 60,
      reservedAt: new Date("2026-09-20T00:00:00.000Z"),
      cancelledAt: null,
      courtSession: {
        startsAt: new Date("2026-09-20T10:00:00.000Z"),
        endsAt: new Date("2026-09-20T11:00:00.000Z"),
        courtCount: 2,
        capacity: 16,
        fee: 0,
        status: "OPEN" as const,
      },
      bookingGroup: {
        id: "group-1",
        userId: "user-1",
        qrTokenHash: "hash",
        qrTokenCiphertext: encryptQrToken("opaque-qr-token", secret),
        paymentPreference: "TOKEN" as const,
        createdAt: new Date("2026-09-20T00:00:00.000Z"),
        updatedAt: new Date("2026-09-20T00:00:00.000Z"),
      },
    }]);
    const transaction = vi.fn(async (callback: (tx: unknown) => unknown) => callback({
      reservation: { findMany },
      bookingGroup: { update: vi.fn() },
    }));
    const prisma = { $transaction: transaction } as unknown as PrismaClient;
    const store = new PrismaReservationStore(prisma, secret);

    const first = await store.listMyReservations("user-1");
    const second = await store.listMyReservations("user-1");

    expect(first[0]).toMatchObject({ paymentPreference: "TOKEN", qrToken: "opaque-qr-token" });
    expect(second[0]).toMatchObject({ paymentPreference: "TOKEN", qrToken: "opaque-qr-token" });
  });

  it("creates encrypted QR storage for a legacy booking group without ciphertext", async () => {
    const findMany = vi.fn(async () => [{
      id: "reservation-1",
      bookingGroupId: "group-1",
      courtSessionId: "session-1",
      userId: "user-1",
      status: "CONFIRMED" as const,
      rank: 1,
      waitlistPosition: null,
      lockedRank: null,
      fee: 60,
      reservedAt: new Date("2026-09-20T00:00:00.000Z"),
      cancelledAt: null,
      courtSession: { startsAt: new Date("2026-09-20T10:00:00.000Z"), endsAt: new Date("2026-09-20T11:00:00.000Z"), courtCount: 2, capacity: 16, fee: 0, status: "OPEN" as const },
      bookingGroup: { id: "group-1", userId: "user-1", qrTokenHash: "old-hash", qrTokenCiphertext: null, paymentPreference: "TOKEN" as const, createdAt: new Date(), updatedAt: new Date() },
    }, {
      id: "reservation-2",
      bookingGroupId: "group-1",
      courtSessionId: "session-1",
      userId: "user-1",
      status: "CONFIRMED" as const,
      rank: 2,
      waitlistPosition: null,
      lockedRank: null,
      fee: 60,
      reservedAt: new Date("2026-09-20T00:01:00.000Z"),
      cancelledAt: null,
      courtSession: { startsAt: new Date("2026-09-20T10:00:00.000Z"), endsAt: new Date("2026-09-20T11:00:00.000Z"), courtCount: 2, capacity: 16, fee: 0, status: "OPEN" as const },
      bookingGroup: { id: "group-1", userId: "user-1", qrTokenHash: "old-hash", qrTokenCiphertext: null, paymentPreference: "TOKEN" as const, createdAt: new Date(), updatedAt: new Date() },
    }]);
    const update = vi.fn();
    const transaction = vi.fn(async (callback: (tx: unknown) => unknown) => callback({ reservation: { findMany }, bookingGroup: { update } }));
    const prisma = { $transaction: transaction } as unknown as PrismaClient;
    const store = new PrismaReservationStore(prisma, "test-qr-pepper");

    const results = await store.listMyReservations("user-1");

    expect(results).toHaveLength(2);
    expect(results[0]?.qrToken).toBeTruthy();
    expect(results[1]?.qrToken).toBe(results[0]?.qrToken);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "group-1" },
      data: expect.objectContaining({ qrTokenHash: expect.any(String), qrTokenCiphertext: expect.stringMatching(/^v1\./) }),
    }));
  });
});
