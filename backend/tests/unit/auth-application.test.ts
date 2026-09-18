import { describe, expect, it } from "vitest";
import { createAuthApplication } from "../../src/modules/auth/application/auth-service.js";
import { normalizePortalIdentity } from "../../src/modules/auth/domain/portal-identity.js";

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

const portalIdentity = normalizePortalIdentity({
  id: "100000000000001",
  identifier: "ray",
  chineseName: "陳宇睿",
  studentId: null,
  academyRecords: null,
  facultyRecords: null,
  email: "ray@example.edu.tw",
});

describe("createAuthApplication", () => {
  it("creates a state-bound session and provisions a first-time member", async () => {
    let stateHash = "";
    const sessions = new Map<string, { userId: string; csrfTokenHash: string; expiresAt: Date }>();
    const store = {
      save: async (input: { stateHash: string; expiresAt: Date }) => {
        stateHash = input.stateHash;
      },
      consume: async (hash: string, now: Date) => hash === stateHash && now < new Date("2030-01-01T00:00:00Z"),
      findByPortalId: async () => null,
      createNormalUser: async () => ({ id: "user-1", role: "MEMBER" as const, membershipTier: "NORMAL" as const, membershipExpiresAt: null }),
      syncExistingUser: async () => {
        throw new Error("not expected");
      },
      createSession: async (input: { userId: string; tokenHash: string; csrfTokenHash: string; expiresAt: Date }) => {
        sessions.set(input.tokenHash, input);
      },
      findSession: async (tokenHash: string, now: Date) => {
        const session = sessions.get(tokenHash);
        return session && session.expiresAt > now ? { userId: session.userId } : null;
      },
      revokeSession: async (tokenHash: string) => {
        sessions.delete(tokenHash);
      },
      getMe: async () => ({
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
          email: "ray@example.edu.tw",
        },
      }),
    };
    const portal = {
      buildAuthorizationUrl: ({ state }: { state: string }) => `https://portal.example/authorize?state=${state}`,
      fetchIdentity: async () => portalIdentity,
    };
    const app = createAuthApplication({ config, store, portal, now: () => new Date("2026-09-15T00:00:00Z") });

    const login = await app.beginPortalLogin();
    const callback = await app.completePortalLogin({ code: "code-1", state: login.stateCookie, stateCookie: login.stateCookie });

    expect(login.authorizationUrl).toContain("https://portal.example/authorize?state=");
    expect(callback.sessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(callback.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(callback.redirectTo).toBe("http://localhost:5173/");
    await expect(app.getCurrentUser({ sessionToken: callback.sessionToken })).resolves.toMatchObject({ id: "user-1" });
  });

  it("rejects a callback whose state cookie does not match the query state", async () => {
    const app = createAuthApplication({
      config,
      store: {
        save: async () => undefined,
        consume: async () => true,
        findByPortalId: async () => null,
        createNormalUser: async () => ({ id: "user-1", role: "MEMBER" as const, membershipTier: "NORMAL" as const, membershipExpiresAt: null }),
        syncExistingUser: async () => {
          throw new Error("not expected");
        },
        createSession: async () => undefined,
        findSession: async () => null,
        revokeSession: async () => undefined,
        getMe: async () => {
          throw new Error("not expected");
        },
      },
      portal: {
        buildAuthorizationUrl: () => "https://portal.example/authorize",
        fetchIdentity: async () => portalIdentity,
      },
    });

    await expect(
      app.completePortalLogin({ code: "code-1", state: "query-state", stateCookie: "different-state" }),
    ).rejects.toMatchObject({ code: "AUTH_STATE_INVALID", statusCode: 401 });
  });
});
