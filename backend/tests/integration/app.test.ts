import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import type { AuthApplication } from "../../src/modules/auth/application/auth-application.js";
import type { MembershipApplication } from "../../src/modules/membership/application/membership-service.js";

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

function createAuthApplication(role: "MEMBER" | "ADMIN" | "SUPER_ADMIN" = "MEMBER"): AuthApplication {
  return {
    beginPortalLogin: async () => ({
      authorizationUrl: "https://portal.example/authorize?state=state-1",
      stateCookie: "state-1",
    }),
    completePortalLogin: async () => ({
      sessionToken: "session-token",
      csrfToken: "csrf-token",
      redirectTo: "http://localhost:5173/",
    }),
    getCurrentUser: async ({ sessionToken }) =>
      sessionToken === "session-token"
        ? {
            id: "user-1",
            role,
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
          }
        : null,
    revokeSession: async () => undefined,
  };
}

function createMembershipApplication(): MembershipApplication {
  return {
    getMembership: async () => ({ tier: "NORMAL", expiresAt: null }),
    redeem: async () => ({ tier: "PREMIUM", expiresAt: new Date("2026-10-15T00:00:00.000Z") }),
    createCode: async () => ({
      id: "code-1",
      code: "NCU-1234",
      codePrefix: "NCU-1234",
      grant: "PREMIUM_MEMBERSHIP" as const,
      expiresAt: new Date("2026-09-23T00:00:00.000Z"),
    }),
    revokeCode: async () => undefined,
  };
}

describe("API application", () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it("returns a public health response", async () => {
    app = await buildApp({ config, auth: createAuthApplication() });
    const response = await app.inject({ method: "GET", url: "/api/v1/healthz" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("redirects to Portal and sets a short-lived state cookie", async () => {
    app = await buildApp({ config, auth: createAuthApplication() });
    const response = await app.inject({ method: "GET", url: "/api/v1/auth/portal" });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe("https://portal.example/authorize?state=state-1");
    expect(response.headers["set-cookie"]).toContain("ncu_mis_session=state-1");
  });

  it("uses the configured __session cookie for the Firebase OAuth state", async () => {
    const firebaseConfig = { ...config, SESSION_COOKIE_NAME: "__session" };
    app = await buildApp({ config: firebaseConfig, auth: createAuthApplication() });
    const start = await app.inject({ method: "GET", url: "/api/v1/auth/portal" });

    expect(start.headers["set-cookie"]).toContain("__session=state-1");

    const callback = await app.inject({
      method: "GET",
      url: "/api/v1/auth/portal/callback?code=code-1&state=state-1",
      headers: { cookie: "__session=state-1" },
    });

    expect(callback.statusCode).toBe(302);
    expect(callback.headers["set-cookie"]).toEqual(
      expect.arrayContaining([expect.stringContaining("__session=session-token")]),
    );
  });

  it("sets the application cookies after a successful callback", async () => {
      app = await buildApp({ config, auth: createAuthApplication() });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/auth/portal/callback?code=code-1&state=state-1",
      headers: { cookie: "ncu_mis_session=state-1" },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe("http://localhost:5173/");
    expect(response.headers["set-cookie"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining("ncu_mis_session=session-token"),
        expect.stringContaining("ncu_mis_csrf=csrf-token"),
      ]),
    );
  });

  it("returns the current user from the HttpOnly session cookie", async () => {
    app = await buildApp({ config, auth: createAuthApplication() });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: {
        cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
        origin: "http://localhost:5173",
        "x-csrf-token": "csrf-token",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().id).toBe("user-1");
    expect(response.headers["x-csrf-token"]).toBe("csrf-token");
  });

  it("exposes the CSRF response header to the frontend origin", async () => {
    app = await buildApp({ config, auth: createAuthApplication() });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: {
        origin: config.FRONTEND_URL,
        cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(config.FRONTEND_URL);
    expect(response.headers["access-control-expose-headers"]).toContain("X-CSRF-Token");
  });

  it("returns a structured 401 error without a session", async () => {
    app = await buildApp({ config, auth: createAuthApplication() });
    const response = await app.inject({ method: "GET", url: "/api/v1/me" });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("AUTH_REQUIRED");
    expect(response.json().error.requestId).toBeTruthy();
  });

  it("uses the same error envelope for an unknown API route", async () => {
    app = await buildApp({ config, auth: createAuthApplication() });
    const response = await app.inject({ method: "GET", url: "/api/v1/does-not-exist" });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: "NOT_FOUND", message: "找不到這個 API 路徑。" } });
  });

  it("redeems a premium code through the authenticated membership API", async () => {
    app = await buildApp({ config, auth: createAuthApplication(), membership: createMembershipApplication() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/membership/premium-codes/redeem",
      headers: {
        cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
        origin: "http://localhost:5173",
        "x-csrf-token": "csrf-token",
      },
      payload: { code: "NCU-DEMO" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ tier: "PREMIUM", expiresAt: "2026-10-15T00:00:00.000Z" });
  });

  it("accepts the verified CSRF header when Firebase strips the CSRF cookie", async () => {
    app = await buildApp({ config, auth: createAuthApplication(), membership: createMembershipApplication() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/membership/premium-codes/redeem",
      headers: {
        cookie: "ncu_mis_session=session-token",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf-token",
      },
      payload: { code: "NCU-DEMO" },
    });

    expect(response.statusCode).toBe(200);
  });

  it("does not expose admin code APIs to a member", async () => {
    app = await buildApp({ config, auth: createAuthApplication(), membership: createMembershipApplication() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/premium-codes",
      headers: {
        cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
        origin: "http://localhost:5173",
        "x-csrf-token": "csrf-token",
      },
      payload: { durationDays: 30 },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("ADMIN_REQUIRED");
  });

  it("lists and permanently deletes membership codes for an admin", async () => {
    let deletedCodeId = "";
    const codeId = "00000000-0000-4000-8000-000000000001";
    let viewerRole: string | undefined;
    const membership = {
      ...createMembershipApplication(),
      listCodes: async (input?: { viewerRole?: string }) => {
        viewerRole = input?.viewerRole;
        return [{ id: codeId, code: "NCU-1234", codePrefix: "NCU-1234", grant: "PREMIUM_MEMBERSHIP" as const, status: "UNUSED" as const, expiresAt: new Date("2026-09-23T00:00:00.000Z"), createdAt: new Date("2026-09-16T00:00:00.000Z"), redeemedAt: null, revokedAt: null }];
      },
      deleteCode: async (input: { codeId: string }) => { deletedCodeId = input.codeId; },
    };
    app = await buildApp({ config, auth: createAuthApplication("ADMIN"), membership });
    const list = await app.inject({ method: "GET", url: "/api/v1/admin/premium-codes", headers: { cookie: "ncu_mis_session=session-token" } });
    const deletion = await app.inject({ method: "DELETE", url: `/api/v1/admin/premium-codes/${codeId}`, headers: { cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token", origin: config.FRONTEND_URL, "x-csrf-token": "csrf-token" } });

    expect(list.statusCode).toBe(200);
    expect(list.json()[0]).toMatchObject({ code: "NCU-1234", status: "UNUSED" });
    expect(viewerRole).toBe("ADMIN");
    expect(deletion.statusCode).toBe(204);
    expect(deletedCodeId).toBe(codeId);
  });

  it("creates targeted membership codes and returns their email queue status", async () => {
    let receivedRecipients: string[] | undefined;
    const membership = {
      ...createMembershipApplication(),
      createCodes: async (input: { recipientUserIds?: string[] }) => {
        receivedRecipients = input.recipientUserIds;
        return [{
          id: "code-1",
          code: "NCU-1234",
          codePrefix: "NCU-1234",
          grant: "PREMIUM_MEMBERSHIP" as const,
          expiresAt: new Date("2026-09-23T00:00:00.000Z"),
          recipient: { userId: "00000000-0000-4000-8000-000000000001", name: "一般會員", email: "member@example.test" },
          emailStatus: "PENDING" as const,
        }];
      },
    };
    app = await buildApp({ config, auth: createAuthApplication("ADMIN"), membership });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/premium-codes/batch",
      headers: {
        cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf-token",
      },
      payload: {
        grant: "PREMIUM_MEMBERSHIP",
        count: 1,
        recipientUserIds: ["00000000-0000-4000-8000-000000000001"],
      },
    });

    expect(response.statusCode).toBe(201);
    expect(receivedRecipients).toEqual(["00000000-0000-4000-8000-000000000001"]);
    expect(response.json()[0]).toMatchObject({ emailStatus: "PENDING", recipient: { email: "member@example.test" } });
  });

  it("does not allow an admin to create administrator role codes", async () => {
    let called = false;
    const membership = {
      ...createMembershipApplication(),
      createCode: async () => {
        called = true;
        throw new Error("should not be called");
      },
    };
    app = await buildApp({ config, auth: createAuthApplication("ADMIN"), membership });
    for (const grant of ["ADMIN_ROLE", "SUPER_ADMIN_ROLE"] as const) {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/admin/premium-codes",
        headers: {
          cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
          origin: config.FRONTEND_URL,
          "x-csrf-token": "csrf-token",
        },
        payload: { grant, recipientUserId: "00000000-0000-4000-8000-000000000001" },
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("SUPER_ADMIN_REQUIRED");
    }
    expect(called).toBe(false);
  });

  it("requires a designated member for a super-admin role code", async () => {
    app = await buildApp({ config, auth: createAuthApplication("SUPER_ADMIN"), membership: createMembershipApplication() });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/premium-codes/batch",
      headers: {
        cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf-token",
      },
      payload: { grant: "SUPER_ADMIN_ROLE", count: 1 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("allows a super admin to create a role code bound to its selected member", async () => {
    let received: { grant?: string; recipientUserIds?: string[] } | undefined;
    const membership = {
      ...createMembershipApplication(),
      createCodes: async (input: { grant: string; recipientUserIds?: string[] }) => {
        received = input;
        return [{
          id: "role-code-1",
          code: "NCU-ROLE1",
          codePrefix: "NCU-ROLE1",
          grant: "ADMIN_ROLE" as const,
          expiresAt: new Date("2026-09-23T00:00:00.000Z"),
          recipient: { userId: "00000000-0000-4000-8000-000000000001", name: "一般會員", email: null },
          emailStatus: "SKIPPED_NO_EMAIL" as const,
        }];
      },
    };
    app = await buildApp({ config, auth: createAuthApplication("SUPER_ADMIN"), membership });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/admin/premium-codes/batch",
      headers: {
        cookie: "ncu_mis_session=session-token; ncu_mis_csrf=csrf-token",
        origin: config.FRONTEND_URL,
        "x-csrf-token": "csrf-token",
      },
      payload: { grant: "ADMIN_ROLE", count: 1, recipientUserIds: ["00000000-0000-4000-8000-000000000001"] },
    });

    expect(response.statusCode).toBe(201);
    expect(received).toMatchObject({ grant: "ADMIN_ROLE", count: 1, recipientUserIds: ["00000000-0000-4000-8000-000000000001"] });
  });

  it("protects the production OpenAPI document with super-admin authentication", async () => {
    const productionConfig = {
      ...config,
      NODE_ENV: "production" as const,
      FRONTEND_URL: "https://badminton.example",
      PORTAL_REDIRECT_URI: "https://badminton.example/api/v1/auth/portal/callback",
    };
    app = await buildApp({ config: productionConfig, auth: createAuthApplication() });
    const response = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("AUTH_REQUIRED");
  });
});
