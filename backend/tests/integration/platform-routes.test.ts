import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import type { AuthApplication } from "../../src/modules/auth/application/auth-application.js";
import type { NotificationApplication } from "../../src/modules/notifications/application/notification-service.js";
import type { WalletApplication, WalletView } from "../../src/modules/wallet/application/wallet-service.js";
import type { CompetitionApplication, CompetitionView } from "../../src/modules/competition/application/competition-service.js";
import type { AdminApplication } from "../../src/modules/admin/application/admin-service.js";
import type { StorageApplication } from "../../src/modules/storage/application/storage-service.js";
import type { AccountingApplication, CashLedgerEntryView } from "../../src/modules/accounting/application/accounting-service.js";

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

const member = {
  id: "user-1",
  role: "MEMBER" as const,
  membership: { tier: "NORMAL" as const, expiresAt: null },
  portal: { identifier: "ray", chineseName: "陳宇睿", studentId: null, academyRecords: null, facultyRecords: null, department: null, grade: null, email: null },
};

const memberUuid1 = "00000000-0000-4000-8000-000000000001";
const memberUuid2 = "00000000-0000-4000-8000-000000000002";

function auth(role: "MEMBER" | "ADMIN" | "SUPER_ADMIN" = "MEMBER"): AuthApplication {
  return {
    beginPortalLogin: async () => ({ authorizationUrl: "https://portal.example", stateCookie: "state" }),
    completePortalLogin: async () => ({ sessionToken: "session", csrfToken: "csrf", redirectTo: "/" }),
    getCurrentUser: async ({ sessionToken }) => sessionToken === "session" ? { ...member, role } : null,
    revokeSession: async () => undefined,
  };
}

const cashEntry: CashLedgerEntryView = {
  id: "entry-1",
  kind: "BALL_PURCHASE",
  direction: "EXPENSE",
  amount: 300,
  userId: null,
  userName: null,
  description: "買球",
  occurredAt: new Date("2026-09-16T00:00:00.000Z"),
  operatorAdminId: "user-1",
  status: "ACTIVE",
  voidedAt: null,
  voidedById: null,
  voidReason: null,
  replacementOfId: null,
};

function accountingApp(): AccountingApplication {
  return {
    recordCashEntry: async () => cashEntry,
    getSummary: async () => ({ income: 100, expense: 300, balance: -200, entries: [cashEntry] }),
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
    markAllRead: async () => undefined,
    deleteForUser: async () => undefined,
    deleteAllForUser: async () => undefined,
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
      chineseName: "陳宇睿",
      studentId: null,
      department: null,
      grade: null,
      email: null,
    }],
    changeRole: async () => undefined,
    getDashboard: async () => ({
      users: { total: 4, admins: 1, premium: 2 },
      courtSessions: { open: 3, upcoming: 2 },
      reservations: { confirmed: 6, waitlisted: 1 },
      activePenalties: 1,
      pendingOutboxJobs: 2,
      accounting: { income: 0, expense: 0, balance: 0, recentEntries: [] },
      recentSessions: [],
      recentCompetitions: [],
    }),
  };
}

function storageApp(): StorageApplication {
  const upload = async () => ({ objectPath: "competitions/competition-1/object-profile.png", uploadUrl: "https://storage.example/upload", expiresAt: new Date("2026-09-15T00:10:00.000Z") });
  return {
    createCompetitionUpload: upload,
  };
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
      url: `/api/v1/admin/wallets/${memberUuid1}/topup`,
      headers: { ...csrfHeaders, "idempotency-key": "topup-1" },
      payload: { amount: 100, reason: "現金入帳" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().balance).toBe(200);
  });

  it("supports an atomic admin wallet top-up for multiple members", async () => {
    let received: { userIds: string[]; amount: number; operatorAdminId: string; idempotencyKey: string } | undefined;
    const batchWallet = {
      ...walletApp(),
      topUpMany: async (input: { userIds: string[]; amount: number; operatorAdminId: string; idempotencyKey: string }) => {
        received = input;
        return input.userIds.map((userId) => ({ userId, wallet }));
      },
    };
    app = await buildApp({ config, auth: auth("ADMIN"), wallet: batchWallet });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/wallets/topup",
      headers: { ...csrfHeaders, "idempotency-key": "batch-topup-1" },
      payload: { userIds: [memberUuid1, memberUuid2], amount: 100, reason: "社團現金加值" },
    });
    expect(response.statusCode).toBe(200);
    expect(received).toEqual({ userIds: [memberUuid1, memberUuid2], amount: 100, operatorAdminId: "user-1", idempotencyKey: "batch-topup-1", reason: "社團現金加值" });
    expect(response.json()).toHaveLength(2);
    expect(response.json()[0]).toMatchObject({ userId: memberUuid1, wallet: { balance: 100 } });
  });

  it("returns a member wallet balance to an admin", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), wallet: walletApp() });
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/admin/wallets/${memberUuid1}`,
      headers: { cookie: "ncu_mis_session=session" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ balance: 100 });
  });

  it("supports an atomic admin wallet refund for multiple members", async () => {
    let received: unknown;
    const batchWallet = {
      ...walletApp(),
      refundMany: async (input: { userIds: string[]; amount: number; operatorAdminId: string; idempotencyKey: string }) => {
        received = input;
        return input.userIds.map((userId) => ({ userId, wallet: { ...wallet, balance: 70 } }));
      },
    };
    app = await buildApp({ config, auth: auth("ADMIN"), wallet: batchWallet });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/wallets/refund",
      headers: { ...csrfHeaders, "idempotency-key": "batch-refund-1" },
      payload: { userIds: [memberUuid1, memberUuid2], amount: 30 },
    });
    expect(response.statusCode).toBe(200);
    expect(received).toEqual({ userIds: [memberUuid1, memberUuid2], amount: 30, operatorAdminId: "user-1", idempotencyKey: "batch-refund-1" });
    expect(response.json()).toHaveLength(2);
    expect(response.json()[0]).toMatchObject({ userId: memberUuid1, wallet: { balance: 70 } });
  });

  it("rejects malformed wallet user ids before reaching the wallet store", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), wallet: walletApp() });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/admin/wallets/not-a-uuid",
      headers: { cookie: "ncu_mis_session=session" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("lists in-app notifications and allows marking one read", async () => {
    app = await buildApp({ config, auth: auth(), notifications: notificationApp() });
    const list = await app.inject({ method: "GET", url: "/api/v1/notifications", headers: { cookie: "ncu_mis_session=session" } });
    expect(list.statusCode).toBe(200);
    expect(list.json()[0].important).toBe(true);
    const read = await app.inject({ method: "POST", url: "/api/v1/notifications/n-1/read", headers: csrfHeaders });
    expect(read.statusCode).toBe(204);
  });

  it("publishes one notification to multiple explicitly selected members", async () => {
    let received: Parameters<NotificationApplication["publish"]>[0] | undefined;
    const notifications = {
      ...notificationApp(),
      publish: async (input: Parameters<NotificationApplication["publish"]>[0]) => {
        received = input;
        return { id: "n-targeted", recipientCount: 2 };
      },
    };
    app = await buildApp({ config, auth: auth("ADMIN"), notifications });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/notifications",
      headers: csrfHeaders,
      payload: { audience: "INDIVIDUAL", individualUserIds: ["user-1", "user-2"], title: "提醒", body: "請查看公告", important: true, sendEmail: true },
    });

    expect(response.statusCode).toBe(201);
    expect(received?.individualUserIds).toEqual(["user-1", "user-2"]);
    expect(received?.sendEmail).toBe(true);
    expect(response.json()).toEqual({ id: "n-targeted", recipientCount: 2 });
  });

  it("supports marking all notifications read and deleting only the current user's copies", async () => {
    const calls: string[] = [];
    const notifications = {
      ...notificationApp(),
      markAllRead: async (userId: string) => { calls.push(`read-all:${userId}`); },
      deleteForUser: async (input: { userId: string; notificationId: string }) => { calls.push(`delete:${input.userId}:${input.notificationId}`); },
      deleteAllForUser: async (userId: string) => { calls.push(`delete-all:${userId}`); },
    };
    app = await buildApp({ config, auth: auth(), notifications });

    const readAll = await app.inject({ method: "POST", url: "/api/v1/notifications/read-all", headers: csrfHeaders });
    const deleteOne = await app.inject({ method: "DELETE", url: "/api/v1/notifications/n-1", headers: csrfHeaders });
    const deleteAll = await app.inject({ method: "DELETE", url: "/api/v1/notifications", headers: csrfHeaders });

    expect(readAll.statusCode).toBe(204);
    expect(deleteOne.statusCode).toBe(204);
    expect(deleteAll.statusCode).toBe(204);
    expect(calls).toEqual(["read-all:user-1", "delete:user-1:n-1", "delete-all:user-1"]);
  });

  it("lists published competitions for members", async () => {
    app = await buildApp({ config, auth: auth(), competitions: competitionApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/competitions", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({ id: "competition-1", registrationUrl: "https://example.com/register" });
  });

  it("allows only a super admin to grant a role", async () => {
    app = await buildApp({ config, auth: auth("SUPER_ADMIN"), admin: adminApp() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/users/user-1/role",
      headers: csrfHeaders,
      payload: { role: "ADMIN" },
    });
    expect(response.statusCode).toBe(204);
  });

  it("rejects role changes from a normal admin at the route boundary", async () => {
    let called = false;
    const admin = { ...adminApp(), changeRole: async () => { called = true; } };
    app = await buildApp({ config, auth: auth("ADMIN"), admin });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/users/user-1/role",
      headers: csrfHeaders,
      payload: { role: "MEMBER" },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("SUPER_ADMIN_REQUIRED");
    expect(called).toBe(false);
  });

  it("records admin cash accounting entries with CSRF and idempotency", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), accounting: accountingApp() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/accounting/entries",
      headers: { ...csrfHeaders, "idempotency-key": "cash-1" },
      payload: { kind: "BALL_PURCHASE", amount: 300, description: "買球" },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ kind: "BALL_PURCHASE", direction: "EXPENSE", amount: 300 });
  });

  it("supports audited cash entry voiding", async () => {
    const voidedEntry = { ...cashEntry, status: "VOIDED" as const, voidedAt: new Date("2026-09-16T01:00:00.000Z"), voidedById: "user-1", voidReason: "輸入錯誤" };
    app = await buildApp({
      config,
      auth: auth("ADMIN"),
      accounting: { ...accountingApp(), voidEntry: async () => voidedEntry },
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/accounting/entries/entry-1/void",
      headers: csrfHeaders,
      payload: { reason: "輸入錯誤" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: "entry-1", status: "VOIDED", voidReason: "輸入錯誤" });
  });

  it("allows an admin to reset an active penalty with an audit reason", async () => {
    let received: { penaltyId: string; actorAdminId: string; reason: string } | undefined;
    const admin = {
      ...adminApp(),
      resetPenalty: async (input: { penaltyId: string; actorAdminId: string; reason: string }) => {
        received = input;
      },
    };
    app = await buildApp({ config, auth: auth("ADMIN"), admin });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/penalties/penalty-1/reset",
      headers: csrfHeaders,
      payload: { reason: "會員已完成補課" },
    });

    expect(response.statusCode).toBe(204);
    expect(received).toEqual({ penaltyId: "penalty-1", actorAdminId: "user-1", reason: "會員已完成補課" });
  });

  it("returns the admin dashboard only to an admin session", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), admin: adminApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/admin/dashboard", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ users: { total: 4 }, reservations: { waitlisted: 1 } });
  });

  it("passes the current admin identity so dashboard sessions can show participation state", async () => {
    let received: { viewerAdminId?: string } | undefined;
    const baseAdmin = adminApp();
    const dashboardAdmin: AdminApplication = {
      ...baseAdmin,
      getDashboard: async (input) => {
        received = input;
        return baseAdmin.getDashboard(input);
      },
    };
    app = await buildApp({ config, auth: auth("ADMIN"), admin: dashboardAdmin });

    const response = await app.inject({ method: "GET", url: "/api/v1/admin/dashboard", headers: { cookie: "ncu_mis_session=session" } });

    expect(response.statusCode).toBe(200);
    expect(received).toEqual({ viewerAdminId: "user-1" });
  });

  it("serializes dashboard accounting and date-based admin previews", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), admin: adminApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/admin/dashboard", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.json().accounting.recentEntries).toEqual([]);
    expect(response.json().recentSessions).toEqual([]);
  });

  it("lists searchable admin users only to an admin session", async () => {
    app = await buildApp({ config, auth: auth("ADMIN"), admin: adminApp() });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users?search=ray",
      headers: { cookie: "ncu_mis_session=session" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([expect.objectContaining({ id: "user-1", chineseName: "陳宇睿" })]);
  });

  it("rejects admin user lookup for a member session", async () => {
    app = await buildApp({ config, auth: auth(), admin: adminApp() });
    const response = await app.inject({ method: "GET", url: "/api/v1/admin/users", headers: { cookie: "ncu_mis_session=session" } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("ADMIN_REQUIRED");
  });

  it("returns protected dashboard details and audit records", async () => {
    const detailAdmin = {
      ...adminApp(),
      getDashboardDetails: async () => ({
        section: "RESERVATIONS" as const,
        users: [],
        sessions: [],
        reservations: [{
          id: "reservation-1",
          userId: "user-1",
          userName: "陳宇睿",
          studentId: null,
          sessionId: "session-1",
          startsAt: new Date("2026-09-20T10:00:00.000Z"),
          endsAt: new Date("2026-09-20T12:00:00.000Z"),
          status: "CONFIRMED" as const,
          rank: 1,
          waitlistPosition: null,
          fee: 120,
          reservedAt: new Date("2026-09-16T00:00:00.000Z"),
          cancelledAt: null,
        }],
        penalties: [],
      }),
      getAuditLogs: async () => [{
        id: "audit-1",
        action: "CASH_LEDGER_CREATE",
        entityType: "CashLedgerEntry",
        entityId: "entry-1",
        actorAdminId: "user-1",
        actorName: "陳宇睿",
        before: null,
        after: { amount: 300 },
        requestId: null,
        createdAt: new Date("2026-09-16T00:00:00.000Z"),
      }],
    };
    app = await buildApp({ config, auth: auth("ADMIN"), admin: detailAdmin });

    const details = await app.inject({ method: "GET", url: "/api/v1/admin/dashboard/details?section=RESERVATIONS", headers: { cookie: "ncu_mis_session=session" } });
    const sessionDetails = await app.inject({ method: "GET", url: "/api/v1/admin/dashboard/details?section=SESSIONS", headers: { cookie: "ncu_mis_session=session" } });
    const auditLogs = await app.inject({ method: "GET", url: "/api/v1/admin/audit-logs?entityType=CashLedgerEntry", headers: { cookie: "ncu_mis_session=session" } });

    expect(details.statusCode).toBe(200);
    expect(details.json().reservations[0]).toMatchObject({ id: "reservation-1", userName: "陳宇睿", fee: 120 });
    expect(details.json().reservations[0].startsAt).toBe("2026-09-20T10:00:00.000Z");
    expect(sessionDetails.statusCode).toBe(200);
    expect(auditLogs.statusCode).toBe(200);
    expect(auditLogs.json()[0]).toMatchObject({ action: "CASH_LEDGER_CREATE", after: { amount: 300 } });
  });

  it("protects the scheduler no-show endpoint with the internal job token", async () => {
    app = await buildApp({
      config: { ...config, SERVICE_MODE: "jobs", INTERNAL_JOB_TOKEN: "internal-job-token-1234" },
      auth: auth(),
      noShowJob: async () => ({ scanned: 2, changed: 1, penaltiesCreated: 1 }),
    });
    const denied = await app.inject({ method: "POST", url: "/internal/jobs/no-show" });
    expect(denied.statusCode).toBe(401);
    const accepted = await app.inject({
      method: "POST",
      url: "/internal/jobs/no-show",
      headers: { authorization: "Bearer scheduler-oidc-token", "x-internal-job-token": "internal-job-token-1234" },
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ scanned: 2, changed: 1, penaltiesCreated: 1 });
  });

  it("protects the expiry cleanup endpoint with the internal job token", async () => {
    app = await buildApp({
      config: { ...config, SERVICE_MODE: "jobs", INTERNAL_JOB_TOKEN: "internal-job-token-1234" },
      auth: auth(),
      cleanupJob: async () => ({ sessionsScanned: 2, sessionsChanged: 1, competitionsScanned: 3, competitionsChanged: 2 }),
    });
    const denied = await app.inject({ method: "POST", url: "/internal/jobs/cleanup" });
    const accepted = await app.inject({ method: "POST", url: "/internal/jobs/cleanup", headers: { authorization: "Bearer scheduler-oidc-token", "x-internal-job-token": "internal-job-token-1234" } });
    expect(denied.statusCode).toBe(401);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ sessionsScanned: 2, sessionsChanged: 1, competitionsScanned: 3, competitionsChanged: 2 });
  });

  it("protects the email worker endpoint with the same internal job token", async () => {
    app = await buildApp({
      config: { ...config, SERVICE_MODE: "jobs", INTERNAL_JOB_TOKEN: "internal-job-token-1234" },
      auth: auth(),
      emailJob: async () => ({ scanned: 2, sent: 1, failed: 1 }),
    });
    const denied = await app.inject({ method: "POST", url: "/internal/jobs/email" });
    const accepted = await app.inject({ method: "POST", url: "/internal/jobs/email", headers: { authorization: "Bearer scheduler-oidc-token", "x-internal-job-token": "internal-job-token-1234" } });
    expect(denied.statusCode).toBe(401);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ scanned: 2, sent: 1, failed: 1 });
  });

  it("does not expose scheduled jobs from the public API service", async () => {
    app = await buildApp({
      config: { ...config, INTERNAL_JOB_TOKEN: "internal-job-token-1234" },
      auth: auth(),
      noShowJob: async () => ({ scanned: 2, changed: 1, penaltiesCreated: 1 }),
    });

    const response = await app.inject({ method: "POST", url: "/internal/jobs/no-show", headers: { "x-internal-job-token": "internal-job-token-1234" } });

    expect(response.statusCode).toBe(404);
  });

  it("does not expose public API routes from the jobs service", async () => {
    app = await buildApp({
      config: { ...config, SERVICE_MODE: "jobs", INTERNAL_JOB_TOKEN: "internal-job-token-1234" },
      auth: auth(),
      noShowJob: async () => ({ scanned: 2, changed: 1, penaltiesCreated: 1 }),
    });

    const response = await app.inject({ method: "GET", url: "/api/v1/auth/portal" });

    expect(response.statusCode).toBe(404);
  });

  it("does not expose the removed avatar endpoints", async () => {
    app = await buildApp({ config, auth: auth(), storage: storageApp() });
    const paths = await Promise.all([
      app.inject({ method: "GET", url: "/api/v1/me/avatar", headers: { cookie: "ncu_mis_session=session" } }),
      app.inject({ method: "POST", url: "/api/v1/me/avatar/upload-url", headers: csrfHeaders, payload: { fileName: "profile.png", contentType: "image/png", sizeBytes: 1024 } }),
      app.inject({ method: "POST", url: "/api/v1/me/avatar", headers: csrfHeaders, payload: { objectPath: "users/user-1/avatar/object-profile.png" } }),
    ]);

    expect(paths.map((response) => response.statusCode)).toEqual([404, 404, 404]);
  });
});
