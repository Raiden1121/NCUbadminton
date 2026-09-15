import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAdminCompetition,
  createAdminCourtSession,
  createReservation,
  getAdminUsers,
  getCourtSessions,
  getMe,
  getPortalLoginUrl,
  logout,
  publishAdminNotification,
  topUpAdminWallet,
} from "../src/lib/api-client.js";

const me = {
  id: "user-1",
  role: "MEMBER" as const,
  membership: { tier: "NORMAL" as const, expiresAt: null },
  portal: {
    identifier: "ray",
    chineseName: "陳宇睿",
    studentId: null,
    academyRecords: null,
    facultyRecords: null,
    email: null,
  },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("web API client", () => {
  it("requests /me with browser credentials and validates the response", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(me), { status: 200, headers: { "content-type": "application/json" } }),
    );

    await expect(getMe("http://localhost:3000")).resolves.toEqual(me);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/me", { credentials: "include" });
  });

  it("turns an unauthenticated response into null", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 401 }));
    await expect(getMe("http://localhost:3000")).resolves.toBeNull();
  });

  it("builds the Portal start URL without putting credentials in the browser", () => {
    expect(getPortalLoginUrl("http://localhost:3000")).toBe("http://localhost:3000/api/v1/auth/portal");
  });

  it("uses the current browser origin when no API base URL is configured", () => {
    vi.stubGlobal("window", { location: { origin: "https://badminton.example.com" } });
    expect(getPortalLoginUrl()).toBe("https://badminton.example.com/api/v1/auth/portal");
  });

  it("sends the CSRF cookie value in the logout header", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

    await logout("http://localhost:3000");
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token" },
    });
  });

  it("validates court sessions and sends CSRF for a reservation", async () => {
    const session = {
      id: "session-1",
      startsAt: "2026-09-20T10:00:00.000Z",
      endsAt: "2026-09-20T12:00:00.000Z",
      courtCount: 2,
      capacity: 8,
      fee: 50,
      status: "OPEN" as const,
    };
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify([session]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: "reservation-1",
        bookingGroupId: "group-1",
        courtSessionId: "session-1",
        status: "CONFIRMED",
        rank: 1,
        waitlistPosition: null,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        fee: session.fee,
        qrToken: "opaque-qr-token",
      }), { status: 201 }));

    await expect(getCourtSessions("http://localhost:3000")).resolves.toEqual([session]);
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    await createReservation("http://localhost:3000", "session-1");
    expect(fetcher).toHaveBeenLastCalledWith("http://localhost:3000/api/v1/court-sessions/session-1/reservations", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token" },
    });
  });

  it("lists admin users with a search query", async () => {
    const users = [{
      id: "user-1",
      role: "MEMBER" as const,
      membershipTier: "NORMAL" as const,
      displayName: null,
      portalIdentifier: "ray",
      chineseName: "陳宇睿",
      studentId: null,
      email: null,
    }];
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(users), { status: 200 }));

    await expect(getAdminUsers("ray", "http://localhost:3000")).resolves.toEqual(users);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/users?search=ray", { credentials: "include" });
  });

  it("creates an admin court session with CSRF protection", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const input = { startsAt: "2026-09-20T10:00:00.000Z", endsAt: "2026-09-20T12:00:00.000Z", courtCount: 2, capacity: 8, fee: 50 };
    const session = { id: "session-1", ...input, status: "OPEN" as const };
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(session), { status: 201 }));

    await expect(createAdminCourtSession(input, "http://localhost:3000")).resolves.toEqual(session);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/court-sessions", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  });

  it("creates an admin competition", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const input = { title: "系羽盃", category: "校內賽", description: "歡迎報名", startsAt: "2026-10-01T00:00:00.000Z", publish: true };
    const competition = { id: "competition-1", title: input.title, category: input.category, description: input.description, startsAt: input.startsAt, location: null, registrationUrl: null, coverObjectPath: null, publishedAt: input.startsAt, archivedAt: null };
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(competition), { status: 201 }));

    await expect(createAdminCompetition(input, "http://localhost:3000")).resolves.toEqual(competition);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/competitions", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  });

  it("tops up a member wallet with an idempotency key", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const wallet = { balance: 200, transactions: [] };
    const input = { amount: 100, reason: "現金入帳" };
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(wallet), { status: 200 }));

    await expect(topUpAdminWallet("user-1", input, "topup-1", "http://localhost:3000")).resolves.toEqual(wallet);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/wallets/user-1/topup", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json", "Idempotency-Key": "topup-1" },
      body: JSON.stringify(input),
    });
  });

  it("publishes an admin notification", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const input = { audience: "ALL_USERS" as const, title: "場地公告", body: "本週六正常開放", important: true };
    const result = { id: "notification-1", recipientCount: 4 };
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(result), { status: 201 }));

    await expect(publishAdminNotification(input, "http://localhost:3000")).resolves.toEqual(result);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/notifications", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  });
});
