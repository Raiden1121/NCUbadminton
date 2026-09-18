import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import type { AuthApplication } from "../../src/modules/auth/application/auth-application.js";
import type {
  ReservationApplication,
  ReservationView,
} from "../../src/modules/reservations/application/reservation-service.js";
import type { CheckInApplication } from "../../src/modules/check-in/application/check-in-service.js";

const config = {
  NODE_ENV: "test" as const,
  SERVICE_MODE: "api" as const,
  PORT: 3000,
  FRONTEND_URL: "http://localhost:5173",
  DATABASE_URL: "postgresql://test",
  SESSION_TOKEN_PEPPER: "test-session-pepper-123456",
  QR_TOKEN_PEPPER: "test-qr-token-pepper-123456",
  PREMIUM_CODE_PEPPER: "test-premium-code-pepper-123456",
  SESSION_COOKIE_NAME: "ncu_mis_session",
  CSRF_COOKIE_NAME: "ncu_mis_csrf",
  PORTAL_CLIENT_ID: "client-id",
  PORTAL_CLIENT_SECRET: "client-secret",
  PORTAL_AUTH_URL: "https://portal.example/authorize",
  PORTAL_TOKEN_URL: "https://portal.example/token",
  PORTAL_USERINFO_URL: "https://portal.example/userinfo",
  PORTAL_REDIRECT_URI: "http://localhost:3000/api/v1/auth/portal/callback",
  PORTAL_SCOPES: "identifier chinese-name student-id academy-records faculty-records email",
};

const user = {
  id: "user-1",
  role: "MEMBER" as const,
  membership: { tier: "NORMAL" as const, expiresAt: null },
  portal: {
    identifier: "ray",
    chineseName: "陳宇睿",
    studentId: null,
    academyRecords: null,
    facultyRecords: null,
    department: null,
    grade: null,
    email: null,
  },
};

function createAuth(): AuthApplication {
  return {
    beginPortalLogin: async () => ({ authorizationUrl: "https://portal.example", stateCookie: "state" }),
    completePortalLogin: async () => ({ sessionToken: "session", csrfToken: "csrf", redirectTo: "/" }),
    getCurrentUser: async ({ sessionToken }) => sessionToken === "session" ? user : null,
    revokeSession: async () => undefined,
  };
}

function createAdminAuth(): AuthApplication {
  return {
    ...createAuth(),
    getCurrentUser: async ({ sessionToken }) => sessionToken === "admin-session" ? { ...user, id: "admin-1", role: "ADMIN" as const } : null,
  };
}

const session = {
  id: "session-1",
  startsAt: new Date("2026-09-20T10:00:00.000Z"),
  endsAt: new Date("2026-09-20T12:00:00.000Z"),
  courtCount: 2,
  capacity: 8,
  status: "OPEN" as const,
  pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 },
};

const reservation: ReservationView = {
  id: "reservation-1",
  bookingGroupId: "group-1",
  courtSessionId: session.id,
  status: "CONFIRMED",
  rank: 1,
  waitlistPosition: null,
  startsAt: session.startsAt,
  endsAt: session.endsAt,
  fee: 120,
  paymentPreference: "TOKEN",
  qrToken: "qr-once",
};

function createReservations(): ReservationApplication {
  return {
    listSessions: async () => [session],
    listMyReservations: async () => [reservation],
    hideMyReservation: async () => undefined,
    createSession: async () => session,
    createSessions: async () => [session],
    reserve: async () => reservation,
    cancel: async () => ({ ...reservation, status: "CANCELLED", cancelledAt: new Date("2026-09-15T00:00:00.000Z") }),
    joinAdminParticipation: async () => undefined,
    cancelAdminParticipation: async () => undefined,
    listSessionParticipants: async () => [
      { id: "member-1", name: "林羽球", kind: "MEMBER" as const, status: "CONFIRMED" as const, rank: 1, waitlistPosition: null },
      { id: "member-2", name: "王候補", kind: "MEMBER" as const, status: "WAITLISTED" as const, rank: null, waitlistPosition: 1 },
      { id: "admin-1", name: "管理員甲", kind: "ADMIN" as const, status: "PARTICIPATING" as const, rank: null, waitlistPosition: null },
    ],
    lockSession: async () => undefined,
    changeCapacity: async () => session,
    cancelSession: async () => undefined,
  };
}

function createCheckIn(): CheckInApplication {
  return {
    checkIn: async () => ({ checkInIds: ["check-in-1"], method: "TOKEN", tokenAmount: 50, cashAmount: 0, nextBalance: 10 }),
  };
}

describe("reservation API", () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;

  afterEach(async () => app?.close());

  it("lists open court sessions for an authenticated member", async () => {
    app = await buildApp({ config, auth: createAuth(), reservations: createReservations() });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/court-sessions",
      headers: { cookie: "ncu_mis_session=session" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({ id: session.id, capacity: 8, pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 } });
  });

  it("lists names and ranking status for session participants without exposing contact fields", async () => {
    app = await buildApp({ config, auth: createAuth(), reservations: createReservations() });
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/court-sessions/${session.id}/participants`,
      headers: { cookie: "ncu_mis_session=session" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      sessionId: session.id,
      participants: [
        { id: "member-1", name: "林羽球", kind: "MEMBER", status: "CONFIRMED", rank: 1, waitlistPosition: null },
        { id: "member-2", name: "王候補", kind: "MEMBER", status: "WAITLISTED", rank: null, waitlistPosition: 1 },
        { id: "admin-1", name: "管理員甲", kind: "ADMIN", status: "PARTICIPATING", rank: null, waitlistPosition: null },
      ],
    });
  });

  it("applies a lower rate limit to participant list reads", async () => {
    app = await buildApp({ config, auth: createAuth(), reservations: createReservations() });

    const responses = [];
    for (let index = 0; index < 31; index += 1) {
      responses.push(await app.inject({
        method: "GET",
        url: `/api/v1/court-sessions/${session.id}/participants`,
        headers: { cookie: "ncu_mis_session=session" },
      }));
    }

    expect(responses.slice(0, 30).every((response) => response.statusCode === 200)).toBe(true);
    expect(responses[30]?.statusCode).toBe(429);
  });

  it("creates consecutive one-hour sessions from a multi-hour range without client fee or capacity fields", async () => {
    let received: unknown;
    app = await buildApp({
      config,
      auth: createAdminAuth(),
      reservations: {
        ...createReservations(),
        createSessions: async (input) => {
          received = input;
          return [
            { ...session, startsAt: input.startsAt, endsAt: new Date("2026-09-20T11:00:00.000Z"), capacity: input.courtCount * 8 },
            { ...session, id: "session-2", startsAt: new Date("2026-09-20T11:00:00.000Z"), endsAt: input.endsAt, capacity: input.courtCount * 8 },
          ];
        },
      },
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/court-sessions",
      headers: {
        cookie: "ncu_mis_session=admin-session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
      },
      payload: { startsAt: "2026-09-20T10:00:00.000Z", endsAt: "2026-09-20T12:00:00.000Z", courtCount: 2 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ startsAt: "2026-09-20T10:00:00.000Z", endsAt: "2026-09-20T11:00:00.000Z", capacity: 16, pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 } }),
      expect.objectContaining({ startsAt: "2026-09-20T11:00:00.000Z", endsAt: "2026-09-20T12:00:00.000Z", capacity: 16, pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 } }),
    ]));
    expect(received).toEqual({
      startsAt: new Date("2026-09-20T10:00:00.000Z"),
      endsAt: new Date("2026-09-20T12:00:00.000Z"),
      courtCount: 2,
      actorAdminId: "admin-1",
    });
  });

  it("rejects non-whole-hour session times", async () => {
    let createCalled = false;
    app = await buildApp({
      config,
      auth: createAdminAuth(),
      reservations: { ...createReservations(), createSessions: async (input) => { createCalled = true; return [{ ...session, ...input }]; } },
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/court-sessions",
      headers: {
        cookie: "ncu_mis_session=admin-session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
      },
      payload: { startsAt: "2026-09-20T10:30:00.000Z", endsAt: "2026-09-20T12:00:00.000Z", courtCount: 2 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("SESSION_TIME_PRECISION_INVALID");
    expect(createCalled).toBe(false);
  });

  it("requires CSRF and trusted origin when reserving a session", async () => {
    app = await buildApp({ config, auth: createAuth(), reservations: createReservations() });
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/court-sessions/${session.id}/reservations`,
      headers: { cookie: "ncu_mis_session=session; ncu_mis_csrf=csrf" },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("ORIGIN_INVALID");
  });

  it("returns reservation rank, payment preference, and QR after a reservation", async () => {
    let received: unknown;
    app = await buildApp({
      config,
      auth: createAuth(),
      reservations: {
        ...createReservations(),
        reserve: async (input) => {
          received = input;
          return reservation;
        },
      },
    });
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/court-sessions/${session.id}/reservations`,
      headers: {
        cookie: "ncu_mis_session=session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
      },
      payload: { paymentPreference: "CASH" },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ id: reservation.id, status: "CONFIRMED", rank: 1, qrToken: "qr-once", paymentPreference: "TOKEN" });
    expect(received).toEqual({ userId: "user-1", courtSessionId: session.id, paymentPreference: "CASH" });
  });

  it("requires a payment preference before creating a reservation", async () => {
    let reserveCalled = false;
    app = await buildApp({
      config,
      auth: createAuth(),
      reservations: {
        ...createReservations(),
        reserve: async () => {
          reserveCalled = true;
          return reservation;
        },
      },
    });
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/court-sessions/${session.id}/reservations`,
      headers: {
        cookie: "ncu_mis_session=session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
      },
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
    expect(reserveCalled).toBe(false);
  });

  it("returns the owner QR and saved payment preference from the reservation list", async () => {
    app = await buildApp({ config, auth: createAuth(), reservations: createReservations() });
    const response = await app.inject({ method: "GET", url: "/api/v1/me/reservations", headers: { cookie: "ncu_mis_session=session" } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject([{ id: reservation.id, qrToken: "qr-once", paymentPreference: "TOKEN" }]);
  });

  it("lets a member hide a reservation history record without exposing another member's record", async () => {
    let received: unknown;
    app = await buildApp({
      config,
      auth: createAuth(),
      reservations: { ...createReservations(), hideMyReservation: async (userId, reservationId) => { received = { userId, reservationId }; } },
    });

    const response = await app.inject({
      method: "DELETE",
      url: "/api/v1/me/reservations/reservation-1",
      headers: {
        cookie: "ncu_mis_session=session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
      },
    });

    expect(response.statusCode).toBe(204);
    expect(received).toEqual({ userId: "user-1", reservationId: "reservation-1" });
  });

  it("does not let an admin create a member reservation", async () => {
    let reserveCalled = false;
    app = await buildApp({
      config,
      auth: createAdminAuth(),
      reservations: { ...createReservations(), reserve: async () => { reserveCalled = true; return reservation; } },
    });
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/court-sessions/${session.id}/reservations`,
      headers: {
        cookie: "ncu_mis_session=admin-session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe("ADMIN_PARTICIPATION_REQUIRED");
    expect(reserveCalled).toBe(false);
  });

  it("requires an existing admin session for QR check-in", async () => {
    app = await buildApp({ config, auth: createAuth(), checkIn: createCheckIn() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/check-ins",
      headers: {
        cookie: "ncu_mis_session=session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
        "idempotency-key": "check-in-request-1",
      },
      payload: { qrToken: "opaque-qr" },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("ADMIN_REQUIRED");
  });

  it("allows an admin to check in only the selected reservations", async () => {
    app = await buildApp({ config, auth: createAdminAuth(), checkIn: createCheckIn() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/check-ins",
      headers: {
        cookie: "ncu_mis_session=admin-session; ncu_mis_csrf=csrf",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf",
        "idempotency-key": "check-in-request-1",
      },
      payload: { qrToken: "opaque-qr", reservationIds: ["r1"] },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ checkInIds: ["check-in-1"], method: "TOKEN" });
  });

  it("exposes admin participation as a capacity-changing operation", async () => {
    app = await buildApp({ config, auth: createAdminAuth(), reservations: createReservations() });
    const join = await app.inject({
      method: "POST",
      url: `/api/v1/admin/court-sessions/${session.id}/participation`,
      headers: { cookie: "ncu_mis_session=admin-session; ncu_mis_csrf=csrf", origin: config.FRONTEND_URL, "x-csrf-token": "csrf" },
    });
    const leave = await app.inject({
      method: "DELETE",
      url: `/api/v1/admin/court-sessions/${session.id}/participation`,
      headers: { cookie: "ncu_mis_session=admin-session; ncu_mis_csrf=csrf", origin: config.FRONTEND_URL, "x-csrf-token": "csrf" },
    });
    expect(join.statusCode).toBe(204);
    expect(leave.statusCode).toBe(204);
  });
});
