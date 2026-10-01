import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { openApiDocument } from "@ncu-mis-badminton/api-contract";
import { buildApp } from "../../src/app.js";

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

function sourceRouteInventory(): Set<string> {
  const appSource = readFileSync(new URL("../../src/app.ts", import.meta.url), "utf8");
  const routeDirectory = new URL("../../src/routes/", import.meta.url);
  const routeSources = existsSync(routeDirectory)
    ? readdirSync(routeDirectory).filter((fileName) => fileName.endsWith(".ts")).map((fileName) => readFileSync(new URL(fileName, routeDirectory), "utf8"))
    : [];
  const source = [appSource, ...routeSources].join("\n");
  const routePattern = /app\.(get|post|patch|put|delete)\(\s*"([^"]+)"/g;
  const routes = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = routePattern.exec(source)) !== null) {
    const path = match[2]!.replace(/:([^/]+)/g, "{$1}");
    if (path.startsWith("/internal/")) continue;
    routes.add(`${match[1]!.toUpperCase()} ${path}`);
  }
  return routes;
}

function documentedRouteInventory(): Set<string> {
  const routes = new Set<string>();
  for (const [path, operations] of Object.entries(openApiDocument.paths)) {
    for (const method of Object.keys(operations)) {
      routes.add(`${method.toUpperCase()} ${path}`);
    }
  }
  return routes;
}

describe("public OpenAPI route inventory", () => {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;

  afterEach(async () => app?.close());

  it("matches the API-mode routes and excludes internal jobs", async () => {
    app = await buildApp({
      config,
      auth: {} as never,
      membership: {} as never,
      reservations: {} as never,
      checkIn: {} as never,
      wallet: {} as never,
      notifications: {} as never,
      competitions: {} as never,
      admin: {} as never,
      accounting: {} as never,
    });

    const sourceRoutes = sourceRouteInventory();
    for (const route of sourceRoutes) {
      const [method, path] = route.split(" ", 2);
      if (!method || !path) continue;
      const runtimePath = path.replace(/\{([^}]+)\}/g, ":$1");
      expect(app.hasRoute({ method: method as never, url: runtimePath }), route).toBe(true);
    }

    expect(documentedRouteInventory()).toEqual(sourceRoutes);
    expect([...documentedRouteInventory()].some((route) => route.includes("/internal/jobs/"))).toBe(false);
    expect(sourceRoutes.has("POST /api/v1/admin/competitions/{competitionId}/attachment-upload-url")).toBe(false);
    expect(documentedRouteInventory().has("POST /api/v1/admin/competitions/{competitionId}/attachment-upload-url")).toBe(false);
  });

  it("keeps route registration out of the application bootstrap", () => {
    const source = readFileSync(new URL("../../src/app.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/\bapp\.(get|post|patch|put|delete)\(/);
  });
});
