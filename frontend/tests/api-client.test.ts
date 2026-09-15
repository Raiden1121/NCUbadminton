import { afterEach, describe, expect, it, vi } from "vitest";
import { createReservation, getCourtSessions, getMe, getPortalLoginUrl, logout } from "../src/lib/api-client.js";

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
});
