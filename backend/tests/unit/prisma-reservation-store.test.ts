import { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PrismaReservationStore } from "../../src/modules/reservations/infrastructure/prisma-reservation-store.js";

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
});
