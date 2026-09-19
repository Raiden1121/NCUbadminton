import { openApiDocument } from "@ncu-mis-badminton/api-contract";
import { AppError, authRequiredError } from "../lib/errors.js";
import { clearAuthCookies, requireCsrf, requireSuperAdmin, requireUser, setOAuthStateCookie, setSessionCookies } from "./guards.js";
import { callbackQuerySchema, returnPathSchema } from "./schemas.js";
import type { RouteContext } from "./types.js";

export function registerPublicRoutes({ app, config, auth }: RouteContext): void {
  app.get("/api/v1/openapi.json", async (request) => {
    if (config.NODE_ENV === "production") {
      const user = await requireUser(request, config, auth);
      requireSuperAdmin(user);
    }
    return openApiDocument;
  });

  app.get("/api/v1/auth/portal", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    const rawReturnPath = (request.query as { returnPath?: unknown } | undefined)?.returnPath;
    const returnPath = returnPathSchema.parse(rawReturnPath);
    const result = await auth.beginPortalLogin(returnPath ? { returnPath } : undefined);
    setOAuthStateCookie(reply, config, result.stateCookie);
    return reply.redirect(result.authorizationUrl);
  });

  app.get("/api/v1/auth/portal/callback", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    const query = callbackQuerySchema.parse(request.query);
    if (query.error || !query.code || !query.state) {
      throw new AppError({
        statusCode: 401,
        code: "PORTAL_AUTH_FAILED",
        message: query.error_description ?? "Portal 登入未完成，請重新嘗試。",
      });
    }

    const userAgent = typeof request.headers["user-agent"] === "string" ? request.headers["user-agent"] : undefined;
    const result = await auth.completePortalLogin({
      code: query.code,
      state: query.state,
      stateCookie: request.cookies[config.SESSION_COOKIE_NAME],
      ...(userAgent ? { userAgent } : {}),
    });
    reply.clearCookie("ncu_mis_oauth_state", { path: "/" });
    setSessionCookies(reply, config, result);
    return reply.redirect(result.redirectTo);
  });

  app.get("/api/v1/me", async (request, reply) => {
    const token = request.cookies[config.SESSION_COOKIE_NAME];
    if (!token) throw authRequiredError();
    const user = await auth.getCurrentUser({ sessionToken: token });
    if (!user) throw authRequiredError();
    const csrfToken = request.cookies[config.CSRF_COOKIE_NAME];
    if (csrfToken) reply.header("X-CSRF-Token", csrfToken);
    return reply.send(user);
  });

  app.post("/api/v1/auth/logout", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const token = request.cookies[config.SESSION_COOKIE_NAME];
    if (token) await auth.revokeSession({ sessionToken: token });
    clearAuthCookies(reply, config);
    return reply.status(204).send();
  });
}
