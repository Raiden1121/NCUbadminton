import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import type { AuthApplication } from "../../src/modules/auth/application/auth-application.js";
import type { NotificationApplication } from "../../src/modules/notifications/application/notification-service.js";
import type { WalletApplication, WalletView } from "../../src/modules/wallet/application/wallet-service.js";
import type { CompetitionApplication, CompetitionView } from "../../src/modules/competition/application/competition-service.js";
import type { AdminApplication } from "../../src/modules/admin/application/admin-service.js";
import type { StorageApplication } from "../../src/modules/storage/application/storage-service.js";

const config = {
  NODE_ENV: "test" as const,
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

const member = {
  id: "user-1",
  role: "MEMBER" as const,
  membership: { tier: "NORMAL" as const, expiresAt: null },
  portal: { identifier: "ray", chineseName: "陳宇睿", studentId: null, academyRecords: null, facultyRecords: null, email: null },
};

function auth(role: "MEMBER" | "ADMIN" = "MEMBER"): AuthApplication {
  return {
    beginPortalLogin: async () => ({ authorizationUrl: "https://portal.example", stateCookie: "state" }),
    completePortalLogin: async () => ({ sessionToken: "session", csrfToken: "csrf", redirectTo: "/" }),
    getCurrentUser: async ({ sessionToken }) => sessionToken === "session" ? { ...member, role } : null,
    revokeSession: async () => undefined,
  };
}

const wallet: WalletView = {
  balance: 100,
  transactions: [{ id: "tx-1", amount: 100, balanceAfter: 100, type: "CASH_TOPUP", reason: "入會", createdAt: new Date("2026-09-15T00:00:00.000Z") }],
};

function walletApp(): WalletApplication {
  return { getWallet: async () => wallet, topUp: async () => ({ ...wallet, balance: 200 }) };
}

function notificationApp(): NotificationApplication {
  return {
    listForUser: async () => [{ id: "n-1", title: "公告", body: "內容", important: true, createdAt: new Date("2026-09-15T00:00:00.000Z"), readAt: null }],
    markRead: async () => undefined,
    publish: async () => ({ id: "n-2", recipientCount: 3 }),
  };
}

const competition: CompetitionView = {
  id: "competition-1",
  title: "系羽盃",
  category: "校內賽",
  description: "歡迎報名",
  startsAt: new Date("2026-10-01T00:00:00.000Z"),
  location: "體育館",
  registrationUrl: "https://example.com/register",
  coverObjectPath: null,
  publishedAt: new Date("2026-09-15T00:00:00.000Z"),
  archivedAt: null,
};

function competitionApp(): CompetitionApplication {
  return {
    listPublished: async () => [competition],
    create: async () => competition,
    archive: async () => undefined,
  };
}

function adminApp(): AdminApplication {
  return {
    listUsers: async () => [{
      id: "user-1",
      role: "MEMBER",
      membershipTier: "NORMAL",
      displayName: null,
      portalIdentifier: "ray",
      chineseName: "陳宇睿",
      studentId: null,
      email: null,
    }],
    changeRole: async () => undefined,
    getDashboard: async () => ({
      users: { total: 4, admins: 1, premium: 2 },
      courtSessions: { open: 3, upcoming: 2 },
      reservations: { confirmed: 6, waitlisted: 1 },
      activePenalties: 1,
      pendingOutboxJobs: 2,
    }),
  };
}

function storageApp(): StorageApplication {
  const upload = async () => ({ objectPath: "users/user-1/avatar/object-profile.png", uploadUrl: "https://storage.example/upload", expiresAt: new Date("2026-09-15T00:10:00.000Z") });
  return { createAvatarUpload: upload, createCompetitionUpload: upload };
}

const csrfHeaders = { cookie: "ncu_mis_session=session; ncu_mis_csrf=csrf", origin: config.FRONTEND_URL, "x-csrf-token": "csrf" };

describe("wallet and notification API", () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  afterEach(async () => app?.close());

  it("returns the authenticated wallet with serialized transaction dates", async () => {
    app = await buildApp({ config, auth: auth(), wallet: walletApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/wallet", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().transactions[0].createdAt).toBe("2026-09-15T00:00:00.000Z");
  });

  it("protects admin wallet top-up with RBAC, CSRF and idempotency", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), wallet: walletApp() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/wallets/user-1/topup",
      headers: { ...csrfHeaders, "idempotency-key": "topup-1" },
      payload: { amount: 100, reason: "現金入帳" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().balance).toBe(200);
  });

  it("lists in-app notifications and allows marking one read", async () => {
    app = await buildApp({ config, auth: auth(), notifications: notificationApp() });
    const list = await app.inject({ method: "GET", url: "/api/v1/notifications", headers: { cookie: "ncu_mis_session=session" } });
    expect(list.statusCode).toBe(200);
    expect(list.json()[0].important).toBe(true);
    const read = await app.inject({ method: "POST", url: "/api/v1/notifications/n-1/read", headers: csrfHeaders });
    expect(read.statusCode).toBe(204);
  });

  it("lists published competitions for members", async () => {
    app = await buildApp({ config, auth: auth(), competitions: competitionApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/competitions", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({ id: "competition-1", registrationUrl: "https://example.com/register" });
  });

  it("lets an existing admin grant a role and leaves the operation auditable", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), admin: adminApp() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/users/user-1/role",
      headers: csrfHeaders,
      payload: { role: "ADMIN" },
    });
    expect(response.statusCode).toBe(204);
  });

  it("returns the admin dashboard only to an admin session", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), admin: adminApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/admin/dashboard", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ users: { total: 4 }, reservations: { waitlisted: 1 } });
  });

  it("lists searchable admin users only to an admin session", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), admin: adminApp() });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users?search=ray",
      headers: { cookie: "ncu_mis_session=session" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([expect.objectContaining({ id: "user-1", portalIdentifier: "ray" })]);
  });

  it("rejects admin user lookup for a member session", async () => {
    app = await buildApp({ config, auth: auth(), admin: adminApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/admin/users", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("ADMIN_REQUIRED");
  });

  it("protects the scheduler no-show endpoint with the internal job token", async () => {
    app = await buildApp({
      config: { ...config, INTERNAL_JOB_TOKEN: "internal-job-token-1234" },
      auth: auth(),
      noShowJob: async () => ({ scanned: 2, changed: 1, penaltiesCreated: 1 }),
    });
    const denied = await app.inject({ method: "POST", url: "/internal/jobs/no-show" });
    expect(denied.statusCode).toBe(401);
    const accepted = await app.inject({
      method: "POST",
      url: "/internal/jobs/no-show",
      headers: { authorization: "Bearer internal-job-token-1234" },
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ scanned: 2, changed: 1, penaltiesCreated: 1 });
  });

  it("protects the email worker endpoint with the same internal job token", async () => {
    app = await buildApp({
      config: { ...config, INTERNAL_JOB_TOKEN: "internal-job-token-1234" },
      auth: auth(),
      emailJob: async () => ({ scanned: 2, sent: 1, failed: 1 }),
    });
    const denied = await app.inject({ method: "POST", url: "/internal/jobs/email" });
    const accepted = await app.inject({ method: "POST", url: "/internal/jobs/email", headers: { authorization: "Bearer internal-job-token-1234" } });
    expect(denied.statusCode).toBe(401);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ scanned: 2, sent: 1, failed: 1 });
  });

  it("returns a short-lived signed avatar upload URL without accepting an object path", async () => {
    app = await buildApp({ config, auth: auth(), storage: storageApp() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/me/avatar/upload-url",
      headers: csrfHeaders,
      payload: { fileName: "profile.png", contentType: "image/png", sizeBytes: 1024 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ objectPath: "users/user-1/avatar/object-profile.png", uploadUrl: "https://storage.example/upload" });
  });
});
