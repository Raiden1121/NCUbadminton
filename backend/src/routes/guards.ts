import { timingSafeEqual } from "node:crypto";
import type { AppConfig } from "@ncu-mis-badminton/config";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";
import { authRequiredError, AppError } from "../lib/errors.js";
import { getCsrfCookieOptions, getSessionCookieOptions } from "../modules/auth/domain/session.js";
import { isAdminRole, isSuperAdminRole } from "../modules/auth/domain/roles.js";
import type { AuthApplication } from "../modules/auth/application/auth-application.js";

export function setSessionCookies(reply: any, config: AppConfig, result: { sessionToken: string; csrfToken: string }): void {
  reply.setCookie(config.SESSION_COOKIE_NAME, result.sessionToken, getSessionCookieOptions(config.NODE_ENV));
  reply.setCookie(config.CSRF_COOKIE_NAME, result.csrfToken, getCsrfCookieOptions(config.NODE_ENV));
}

export function setOAuthStateCookie(reply: any, config: AppConfig, state: string): void {
  reply.setCookie(config.SESSION_COOKIE_NAME, state, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60,
  });
}

export function clearAuthCookies(reply: any, config: AppConfig): void {
  reply.clearCookie(config.SESSION_COOKIE_NAME, { path: "/" });
  reply.clearCookie(config.CSRF_COOKIE_NAME, { path: "/" });
  reply.clearCookie("ncu_mis_oauth_state", { path: "/" });
}

export async function requireCsrf(
  request: { cookies: Record<string, string | undefined>; headers: Record<string, string | string[] | undefined> },
  config: AppConfig,
  auth?: AuthApplication,
): Promise<void> {
  const sessionToken = request.cookies[config.SESSION_COOKIE_NAME];
  if (!sessionToken) return;
  const originHeader = request.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (origin !== config.FRONTEND_URL) {
    throw new AppError({ statusCode: 403, code: "ORIGIN_INVALID", message: "請求來源未通過驗證。" });
  }
  const cookieToken = request.cookies[config.CSRF_COOKIE_NAME];
  const headerValue = request.headers["x-csrf-token"];
  const csrfHeader = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!csrfHeader || (cookieToken && cookieToken !== csrfHeader)) {
    throw new AppError({ statusCode: 403, code: "CSRF_INVALID", message: "請求驗證失效，請重新操作。" });
  }
  if (auth?.verifyCsrf && !(await auth.verifyCsrf({ sessionToken, csrfToken: csrfHeader }))) {
    throw new AppError({ statusCode: 403, code: "CSRF_INVALID", message: "請求驗證失效，請重新操作。" });
  }
}

export async function requireUser(
  request: { cookies: Record<string, string | undefined> },
  config: AppConfig,
  auth: AuthApplication,
): Promise<MeResponse> {
  const token = request.cookies[config.SESSION_COOKIE_NAME];
  if (!token) throw authRequiredError();
  const user = await auth.getCurrentUser({ sessionToken: token });
  if (!user) throw authRequiredError();
  return user;
}

export function requireAdmin(user: MeResponse): void {
  if (!isAdminRole(user.role)) {
    throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以執行這項操作。" });
  }
}

export function requireSuperAdmin(user: MeResponse): void {
  if (!isSuperAdminRole(user.role)) {
    throw new AppError({ statusCode: 403, code: "SUPER_ADMIN_REQUIRED", message: "只有最高管理員可以執行這項操作。" });
  }
}

export function requireInternalJob(request: { headers: Record<string, string | string[] | undefined> }, config: AppConfig): void {
  const configured = config.INTERNAL_JOB_TOKEN;
  const value = request.headers["x-internal-job-token"];
  const token = Array.isArray(value) ? value[0] : value;
  const expected = configured ?? "";
  const actualBuffer = Buffer.from(token ?? "");
  const expectedBuffer = Buffer.from(expected);
  if (!configured || actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) {
    throw new AppError({ statusCode: 401, code: "INTERNAL_JOB_UNAUTHORIZED", message: "內部工作請求未通過驗證。" });
  }
}
