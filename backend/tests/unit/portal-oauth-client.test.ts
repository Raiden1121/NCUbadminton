import { describe, expect, it } from "vitest";
import { PortalOAuthClient } from "../../src/modules/auth/infrastructure/portal-oauth-client.js";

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
  PORTAL_AUTH_URL: "https://portal.example/oauth2/authorization",
  PORTAL_TOKEN_URL: "https://portal.example/oauth2/token",
  PORTAL_USERINFO_URL: "https://portal.example/apis/oauth/v1/info",
  PORTAL_REDIRECT_URI: "http://localhost:3000/api/v1/auth/portal/callback",
  PORTAL_SCOPES: "identifier chinese-name student-id academy-records faculty-records email",
};

describe("PortalOAuthClient", () => {
  it("builds a standard authorization-code URL with the registered redirect URI", () => {
    const client = new PortalOAuthClient(config, async () => new Response());
    const url = new URL(client.buildAuthorizationUrl({ state: "state-1" }));

    expect(url.origin + url.pathname).toBe("https://portal.example/oauth2/authorization");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("client-id");
    expect(url.searchParams.get("redirect_uri")).toBe(config.PORTAL_REDIRECT_URI);
    expect(url.searchParams.get("scope")).toBe(config.PORTAL_SCOPES);
    expect(url.searchParams.get("state")).toBe("state-1");
  });

  it("exchanges the code with Basic Auth and fetches the selected identity fields", async () => {
    const calls: Request[] = [];
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(new Request(input, init));
      if (calls.length === 1) {
        return new Response(JSON.stringify({ access_token: "portal-access-token", token_type: "Bearer" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        '{"id":9007199254740993,"identifier":"ray","chineseName":"陳宇睿","studentId":null,"academyRecords":null,"facultyRecords":null,"email":"ray@example.edu.tw","mobilePhone":"do-not-store"}',
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    const client = new PortalOAuthClient(config, fetcher);

    const identity = await client.fetchIdentity("code-1");

    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe(config.PORTAL_TOKEN_URL);
    expect(calls[0]?.headers.get("accept")).toBe("application/json");
    expect(calls[0]?.headers.get("authorization")).toBe(`Basic ${Buffer.from("client-id:client-secret").toString("base64")}`);
    expect(await calls[0]?.text()).toContain("grant_type=authorization_code");
    expect(calls[1]?.headers.get("authorization")).toBe("Bearer portal-access-token");
    expect(identity.id).toBe(9007199254740993n);
    expect(identity.identifier).toBe("ray");
    expect(identity.mobilePhone).toBe("do-not-store");
  });
});
