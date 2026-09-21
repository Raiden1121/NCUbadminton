import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAdminCompetition,
  createAdminCourtSession,
  createAdminMembershipCodes,
  deleteAdminMembershipCode,
  listAdminMembershipCodes,
  archiveAdminCourtSession,
  archiveAdminCompetition,
  voidAdminCashEntry,
  resetAdminPenalty,
  getAdminAccountingSummary,
  getAdminDashboardDetails,
  getAdminAuditLogs,
  createReservation,
  getAdminUsers,
  getCourtSessions,
  getMe,
  getPortalLoginUrl,
  joinAdminCourtSession,
  logout,
  markAllNotificationsRead,
  deleteAllNotifications,
  deleteNotification,
  markNotificationRead,
  publishAdminNotification,
  getAdminWallet,
  refundAdminWallets,
  topUpAdminWallet,
  topUpAdminWallets,
  cancelAdminCourtSession,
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
    department: null,
    grade: null,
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

  it("uses the CSRF token exposed by the API when the API is on another origin", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(me), {
        status: 200,
        headers: { "content-type": "application/json", "x-csrf-token": "api-csrf-token" },
      }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await getMe("https://api.example.com");
    vi.stubGlobal("document", { cookie: "" });
    await logout("https://api.example.com");

    expect(fetcher).toHaveBeenLastCalledWith("https://api.example.com/api/v1/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "api-csrf-token" },
    });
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
      pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 },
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
        fee: 120,
        paymentPreference: "TOKEN",
        qrToken: "opaque-qr-token",
      }), { status: 201 }));

    await expect(getCourtSessions("http://localhost:3000")).resolves.toEqual([session]);
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    await createReservation("http://localhost:3000", "session-1", "TOKEN");
    expect(fetcher).toHaveBeenLastCalledWith("http://localhost:3000/api/v1/court-sessions/session-1/reservations", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json" },
      body: JSON.stringify({ paymentPreference: "TOKEN" }),
    });
  });

  it("lets an admin join and cancel a court session without a member reservation", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(joinAdminCourtSession("session-1", "http://localhost:3000")).resolves.toBeUndefined();
    await expect(cancelAdminCourtSession("session-1", "http://localhost:3000")).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenNthCalledWith(1, "http://localhost:3000/api/v1/admin/court-sessions/session-1/participation", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token" },
    });
    expect(fetcher).toHaveBeenNthCalledWith(2, "http://localhost:3000/api/v1/admin/court-sessions/session-1/participation", {
      method: "DELETE",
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
      chineseName: "陳宇睿",
      studentId: null,
      department: null,
      grade: null,
      email: null,
    }];
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(users), { status: 200 }));

    await expect(getAdminUsers("ray", "http://localhost:3000")).resolves.toEqual(users);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/users?search=ray", { credentials: "include" });
  });

  it("loads admin dashboard details and audit logs", async () => {
    const details = { section: "USERS", users: [], sessions: [], reservations: [], penalties: [] };
    const sessionDetails = { section: "SESSIONS", users: [], sessions: [{ id: "session-1", startsAt: "2026-09-20T10:00:00.000Z", endsAt: "2026-09-20T12:00:00.000Z", courtCount: 2, capacity: 16, pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 }, status: "OPEN" as const }], reservations: [], penalties: [] };
    const auditLogs = [{
      id: "audit-1",
      action: "CASH_LEDGER_CREATE",
      entityType: "CashLedgerEntry",
      entityId: "entry-1",
      actorAdminId: "user-1",
      actorName: "陳宇睿",
      before: null,
      after: { amount: 300 },
      requestId: null,
      createdAt: "2026-09-16T00:00:00.000Z",
    }];
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(details), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(sessionDetails), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(auditLogs), { status: 200 }));

    await expect(getAdminDashboardDetails("RESERVATIONS", "http://localhost:3000")).resolves.toEqual(details);
    await expect(getAdminDashboardDetails("SESSIONS", "http://localhost:3000")).resolves.toEqual(sessionDetails);
    await expect(getAdminAuditLogs({ entityType: "CashLedgerEntry" }, "http://localhost:3000")).resolves.toEqual(auditLogs);
    expect(fetcher).toHaveBeenNthCalledWith(1, "http://localhost:3000/api/v1/admin/dashboard/details?section=RESERVATIONS", { credentials: "include" });
    expect(fetcher).toHaveBeenNthCalledWith(2, "http://localhost:3000/api/v1/admin/dashboard/details?section=SESSIONS", { credentials: "include" });
    expect(fetcher).toHaveBeenNthCalledWith(3, "http://localhost:3000/api/v1/admin/audit-logs?entityType=CashLedgerEntry", { credentials: "include" });
  });

  it("creates an admin court session with CSRF protection", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const input = { startsAt: "2026-09-20T10:00:00.000Z", endsAt: "2026-09-20T12:00:00.000Z", courtCount: 2 };
    const sessions = [
      { id: "session-1", startsAt: input.startsAt, endsAt: "2026-09-20T11:00:00.000Z", courtCount: 2, capacity: 16, pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 }, status: "OPEN" as const },
      { id: "session-2", startsAt: "2026-09-20T11:00:00.000Z", endsAt: input.endsAt, courtCount: 2, capacity: 16, pricing: { normalHourlyFee: 60, premiumHourlyFee: 30 }, status: "OPEN" as const },
    ];
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(sessions), { status: 201 }));

    await expect(createAdminCourtSession(input, "http://localhost:3000")).resolves.toEqual(sessions);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/court-sessions", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  });

  it("supports batch membership codes and audited admin corrections", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const codes = [{ id: "code-1", code: "NCU-ONE", codePrefix: "NCU-ONE", grant: "PREMIUM_MEMBERSHIP" as const, expiresAt: "2026-09-23T00:00:00.000Z", recipient: null, emailStatus: "NOT_REQUESTED" as const }];
    const entry = { id: "entry-1", kind: "BALL_PURCHASE" as const, direction: "EXPENSE" as const, amount: 300, userId: null, userName: null, description: "買球", occurredAt: "2026-09-16T00:00:00.000Z", operatorAdminId: "admin-1", status: "ACTIVE" as const, voidedAt: null, voidedById: null, voidReason: null, replacementOfId: null };
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(codes), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(entry), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ income: 0, expense: 300, balance: -300, entries: [entry] }), { status: 200 }));

    await expect(createAdminMembershipCodes({ grant: "PREMIUM_MEMBERSHIP", count: 1 }, "http://localhost:3000")).resolves.toEqual(codes);
    await expect(voidAdminCashEntry("entry-1", "輸入錯誤", "http://localhost:3000")).resolves.toEqual(entry);
    await expect(archiveAdminCourtSession("session-1", "http://localhost:3000")).resolves.toBeUndefined();
    await expect(archiveAdminCompetition("competition-1", "http://localhost:3000")).resolves.toBeUndefined();
    await expect(getAdminAccountingSummary("http://localhost:3000", { from: "2026-09-09T00:00:00.000Z", to: "2026-09-16T00:00:00.000Z" })).resolves.toMatchObject({ expense: 300 });
    expect(fetcher).toHaveBeenNthCalledWith(1, "http://localhost:3000/api/v1/admin/premium-codes/batch", expect.objectContaining({ method: "POST" }));
    expect(fetcher).toHaveBeenNthCalledWith(2, "http://localhost:3000/api/v1/admin/accounting/entries/entry-1/void", expect.objectContaining({ method: "POST" }));
  });

  it("resets a penalty with CSRF protection and an internal reason", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

    await expect(resetAdminPenalty("penalty-1", "已完成補課", "http://localhost:3000")).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/penalties/penalty-1/reset", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "已完成補課" }),
    });
  });

  it("sends one recipient id per targeted membership code batch", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const codes = [{ id: "code-1", code: "NCU-ONE", codePrefix: "NCU-ONE", grant: "PREMIUM_MEMBERSHIP" as const, expiresAt: "2026-09-23T00:00:00.000Z", recipient: { userId: "user-1", name: "一般會員", email: "member@example.test" }, emailStatus: "PENDING" as const }];
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(codes), { status: 201 }));

    await expect(createAdminMembershipCodes({ grant: "PREMIUM_MEMBERSHIP", count: 1, recipientUserIds: ["user-1"] }, "http://localhost:3000")).resolves.toEqual(codes);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/premium-codes/batch", expect.objectContaining({
      body: JSON.stringify({ grant: "PREMIUM_MEMBERSHIP", count: 1, recipientUserIds: ["user-1"] }),
    }));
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

  it("tops up several member wallets through the batch endpoint", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const result = [{ userId: "user-1", wallet: { balance: 200, transactions: [] } }, { userId: "user-2", wallet: { balance: 200, transactions: [] } }];
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(result), { status: 200 }));

    await expect(topUpAdminWallets({ userIds: ["user-1", "user-2"], amount: 100, reason: "現金加值" }, "batch-1", "http://localhost:3000")).resolves.toEqual(result);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/wallets/topup", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "Idempotency-Key": "batch-1" }),
      body: JSON.stringify({ userIds: ["user-1", "user-2"], amount: 100, reason: "現金加值" }),
    }));
  });

  it("loads an admin wallet balance", async () => {
    const wallet = { balance: 70, transactions: [] };
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(wallet), { status: 200 }));

    await expect(getAdminWallet("user-1", "http://localhost:3000")).resolves.toEqual(wallet);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/wallets/user-1", { credentials: "include" });
  });

  it("refunds several member wallets through the batch endpoint", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const result = [{ userId: "user-1", wallet: { balance: 70, transactions: [] } }, { userId: "user-2", wallet: { balance: 70, transactions: [] } }];
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(result), { status: 200 }));

    await expect(refundAdminWallets({ userIds: ["user-1", "user-2"], amount: 30 }, "refund-batch-1", "http://localhost:3000")).resolves.toEqual(result);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/wallets/refund", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token", "Content-Type": "application/json", "Idempotency-Key": "refund-batch-1" },
      body: JSON.stringify({ userIds: ["user-1", "user-2"], amount: 30 }),
    });
  });

  it("lists and permanently deletes an admin membership code", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const records = [{ id: "code-1", code: "NCU-ONE", codePrefix: "NCU-ONE", grant: "PREMIUM_MEMBERSHIP" as const, status: "UNUSED" as const, expiresAt: "2026-09-23T00:00:00.000Z", createdAt: "2026-09-16T00:00:00.000Z", redeemedAt: null, revokedAt: null, recipient: null, emailStatus: "NOT_REQUESTED" as const }];
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(records), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(listAdminMembershipCodes("http://localhost:3000")).resolves.toEqual(records);
    await expect(deleteAdminMembershipCode("code-1", "http://localhost:3000")).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenNthCalledWith(1, "http://localhost:3000/api/v1/admin/premium-codes", { credentials: "include" });
    expect(fetcher).toHaveBeenNthCalledWith(2, "http://localhost:3000/api/v1/admin/premium-codes/code-1", expect.objectContaining({ method: "DELETE" }));
  });

  it("publishes an admin notification", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const input = { audience: "ALL_USERS" as const, title: "場地公告", body: "本週六正常開放", important: true, sendEmail: true };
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

  it("supports notification read-all and per-user deletion actions", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await markAllNotificationsRead("http://localhost:3000");
    await deleteNotification("notification-1", "http://localhost:3000");
    await deleteAllNotifications("http://localhost:3000");

    expect(fetcher).toHaveBeenNthCalledWith(1, "http://localhost:3000/api/v1/notifications/read-all", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token" },
    });
    expect(fetcher).toHaveBeenNthCalledWith(2, "http://localhost:3000/api/v1/notifications/notification-1", {
      method: "DELETE",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token" },
    });
    expect(fetcher).toHaveBeenNthCalledWith(3, "http://localhost:3000/api/v1/notifications", {
      method: "DELETE",
      credentials: "include",
      headers: { "X-CSRF-Token": "csrf-token" },
    });
  });
});
