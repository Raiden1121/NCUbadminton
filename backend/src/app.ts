import cookie from "@fastify/cookie";
import { timingSafeEqual } from "node:crypto";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppConfig } from "@ncu-mis-badminton/config";
import { apiErrorSchema, openApiDocument } from "@ncu-mis-badminton/api-contract";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";
import { authRequiredError, AppError } from "./lib/errors.js";
import {
  getCsrfCookieOptions,
  getSessionCookieOptions,
} from "./modules/auth/domain/session.js";
import type { AuthApplication } from "./modules/auth/application/auth-application.js";
import type { MembershipApplication, MembershipCodeRecordView, MembershipCodeView } from "./modules/membership/application/membership-service.js";
import type { ReservationApplication, CourtSessionView, ReservationView } from "./modules/reservations/application/reservation-service.js";
import type { CheckInApplication } from "./modules/check-in/application/check-in-service.js";
import type { WalletApplication, WalletView } from "./modules/wallet/application/wallet-service.js";
import type { NotificationApplication, NotificationView } from "./modules/notifications/application/notification-service.js";
import { assertWholeHourSession } from "./modules/reservations/domain/pricing.js";
import type { CompetitionApplication, CompetitionView } from "./modules/competition/application/competition-service.js";
import type {
  AdminApplication,
  AdminAuditLogView,
  AdminDashboardDetailsView,
  AdminDashboardView,
  AdminSessionDetailsView,
  AdminUserActivityView,
} from "./modules/admin/application/admin-service.js";
import type { StorageApplication, SignedUpload } from "./modules/storage/application/storage-service.js";
import { isAdminRole, isSuperAdminRole } from "./modules/auth/domain/roles.js";
import type { AccountingApplication, CashLedgerEntryView } from "./modules/accounting/application/accounting-service.js";
import type { SessionParticipantView } from "./modules/reservations/application/reservation-service.js";

const callbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  error: z.string().min(1).optional(),
  error_description: z.string().optional(),
});

const returnPathSchema = z.string().startsWith("/").optional();

export interface AppDependencies {
  config: AppConfig;
  auth: AuthApplication;
  membership?: MembershipApplication;
  reservations?: ReservationApplication;
  checkIn?: CheckInApplication;
  wallet?: WalletApplication;
  notifications?: NotificationApplication;
  competitions?: CompetitionApplication;
  admin?: AdminApplication;
  cleanupJob?: () => Promise<{
    sessionsScanned: number;
    sessionsChanged: number;
    competitionsScanned: number;
    competitionsChanged: number;
  }>;
  noShowJob?: () => Promise<{ scanned: number; changed: number; penaltiesCreated: number }>;
  emailJob?: () => Promise<{ scanned: number; sent: number; failed: number }>;
  storage?: StorageApplication;
  accounting?: AccountingApplication;
}

function setSessionCookies(reply: any, config: AppConfig, result: { sessionToken: string; csrfToken: string }) {
  reply.setCookie(config.SESSION_COOKIE_NAME, result.sessionToken, getSessionCookieOptions(config.NODE_ENV));
  reply.setCookie(config.CSRF_COOKIE_NAME, result.csrfToken, getCsrfCookieOptions(config.NODE_ENV));
}

function setOAuthStateCookie(reply: any, config: AppConfig, state: string): void {
  reply.setCookie("ncu_mis_oauth_state", state, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60,
  });
}

function clearAuthCookies(reply: any, config: AppConfig): void {
  reply.clearCookie(config.SESSION_COOKIE_NAME, { path: "/" });
  reply.clearCookie(config.CSRF_COOKIE_NAME, { path: "/" });
  reply.clearCookie("ncu_mis_oauth_state", { path: "/" });
}

async function requireCsrf(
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
  if (!cookieToken || !csrfHeader || cookieToken !== csrfHeader) {
    throw new AppError({ statusCode: 403, code: "CSRF_INVALID", message: "請求驗證失效，請重新操作。" });
  }
  if (auth?.verifyCsrf && !(await auth.verifyCsrf({ sessionToken, csrfToken: csrfHeader }))) {
    throw new AppError({ statusCode: 403, code: "CSRF_INVALID", message: "請求驗證失效，請重新操作。" });
  }
}

async function requireUser(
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

function requireAdmin(user: MeResponse): void {
  if (!isAdminRole(user.role)) {
    throw new AppError({ statusCode: 403, code: "ADMIN_REQUIRED", message: "只有管理員可以執行這項操作。" });
  }
}

function requireSuperAdmin(user: MeResponse): void {
  if (!isSuperAdminRole(user.role)) {
    throw new AppError({ statusCode: 403, code: "SUPER_ADMIN_REQUIRED", message: "只有最高管理員可以執行這項操作。" });
  }
}

function requireInternalJob(request: { headers: Record<string, string | string[] | undefined> }, config: AppConfig): void {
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

const premiumCodeRedeemSchema = z.object({ code: z.string().trim().min(1).max(128) });
const premiumCodeCreateBaseSchema = z.object({
  grant: z.enum(["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"]),
  recipientUserId: z.string().uuid().optional(),
});
const premiumCodeCreateSchema = premiumCodeCreateBaseSchema.superRefine((value, context) => {
  if (value.grant !== "PREMIUM_MEMBERSHIP" && !value.recipientUserId) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["recipientUserId"], message: "管理員角色入會碼必須指定會員。" });
  }
});
const premiumCodeBatchSchema = premiumCodeCreateBaseSchema.extend({
  count: z.coerce.number().int().min(1).max(50),
  recipientUserIds: z.array(z.string().uuid()).min(1).max(50).optional(),
}).superRefine((value, context) => {
  if (value.grant !== "PREMIUM_MEMBERSHIP" && (!value.recipientUserIds || value.recipientUserIds.length === 0)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["recipientUserIds"], message: "管理員角色入會碼必須指定會員。" });
  }
  if (value.recipientUserId) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["recipientUserId"], message: "批次入會碼請使用 recipientUserIds。" });
  }
});
const sessionRangeQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});
const sessionCreateSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  courtCount: z.coerce.number().int().min(1).max(100),
});
const capacitySchema = z.object({ capacity: z.coerce.number().int().min(1).max(1000) });
const idParamSchema = z.object({ id: z.string().min(1).max(100) });
const reservationIdParamSchema = z.object({ reservationId: z.string().min(1).max(100) });
const cancelBodySchema = z.object({ reason: z.string().trim().max(200).optional() });
const reservationCreateSchema = z.object({ paymentPreference: z.enum(["TOKEN", "CASH"]) });
const checkInBodySchema = z.object({
  qrToken: z.string().trim().min(1).max(512),
  reservationIds: z.array(z.string().min(1).max(100)).max(100).optional(),
});
const walletTopUpSchema = z.object({ amount: z.coerce.number().int().min(1).max(1_000_000), reason: z.string().trim().max(200).optional() });
const walletBatchTopUpSchema = z.object({
  userIds: z.array(z.string().trim().uuid()).min(1).max(100),
  amount: z.coerce.number().int().min(1).max(1_000_000),
  reason: z.string().trim().max(200).optional(),
}).superRefine((value, context) => {
  if (new Set(value.userIds).size !== value.userIds.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["userIds"], message: "會員不可重複。" });
});
const walletBatchRefundSchema = z.object({
  userIds: z.array(z.string().trim().uuid()).min(1).max(100),
  amount: z.coerce.number().int().min(1).max(1_000_000),
}).superRefine((value, context) => {
  if (new Set(value.userIds).size !== value.userIds.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["userIds"], message: "會員不可重複。" });
});
const notificationIdParamSchema = z.object({ notificationId: z.string().min(1).max(100) });
const notificationPublishSchema = z.object({
  audience: z.enum(["ALL_USERS", "PREMIUM_MEMBERS", "NORMAL_MEMBERS", "SESSION_RESERVERS", "INDIVIDUAL"]),
  individualUserId: z.string().min(1).max(100).optional(),
  individualUserIds: z.array(z.string().min(1).max(100)).min(1).max(100).optional(),
  courtSessionId: z.string().min(1).max(100).optional(),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
  important: z.boolean().default(false),
}).superRefine((value, context) => {
  if (value.individualUserIds && new Set(value.individualUserIds).size !== value.individualUserIds.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["individualUserIds"], message: "會員不可重複。" });
  }
  if (value.individualUserId && value.individualUserIds) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["individualUserIds"], message: "請使用 individualUserIds，不要同時傳送 individualUserId。" });
  }
});
const competitionCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(20_000),
  startsAt: z.string().datetime({ offset: true }),
  location: z.string().trim().max(200).optional(),
  registrationUrl: z.string().trim().max(2000).optional(),
  publish: z.boolean().default(false),
});
const competitionIdParamSchema = z.object({ competitionId: z.string().min(1).max(100) });
const userIdParamSchema = z.object({ userId: z.string().min(1).max(100) });
const walletUserIdParamSchema = z.object({ userId: z.string().uuid() });
const adminUserQuerySchema = z.object({ search: z.string().trim().max(100).optional() });
const adminDashboardDetailsQuerySchema = z.object({ section: z.enum(["USERS", "SESSIONS", "RESERVATIONS", "PENALTIES"]) });
const penaltyIdParamSchema = z.object({ penaltyId: z.string().min(1).max(100) });
const penaltyResetSchema = z.object({ reason: z.string().trim().min(1).max(500) });
const adminAuditLogQuerySchema = z.object({
  entityType: z.string().trim().max(100).optional(),
  entityId: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
const roleBodySchema = z.object({ role: z.enum(["MEMBER", "ADMIN", "SUPER_ADMIN"]) });
const cashEntrySchema = z.object({
  kind: z.enum(["TOKEN_TOPUP", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"]),
  amount: z.coerce.number().int().min(1).max(1_000_000),
  userId: z.string().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  occurredAt: z.string().datetime({ offset: true }).optional(),
});
const cashVoidSchema = z.object({ reason: z.string().trim().min(1).max(500) });
const cashCorrectionSchema = z.object({
  kind: z.enum(["TOKEN_TOPUP", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"]),
  amount: z.coerce.number().int().min(1).max(1_000_000),
  userId: z.string().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  occurredAt: z.string().datetime({ offset: true }).optional(),
  reason: z.string().trim().min(1).max(500),
});
const cashSummaryQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});
const uploadRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(100),
  sizeBytes: z.coerce.number().int().positive().max(5 * 1024 * 1024),
});

function serializeSession(session: CourtSessionView & { adminParticipation?: boolean }) {
  return {
    id: session.id,
    startsAt: session.startsAt.toISOString(),
    endsAt: session.endsAt.toISOString(),
    courtCount: session.courtCount,
    capacity: session.capacity,
    pricing: session.pricing,
    status: session.status,
    ...(session.adminParticipation !== undefined ? { adminParticipation: session.adminParticipation } : {}),
  };
}

function serializeReservation(reservation: ReservationView) {
  return {
    ...reservation,
    startsAt: reservation.startsAt.toISOString(),
    endsAt: reservation.endsAt.toISOString(),
    ...(reservation.cancelledAt ? { cancelledAt: reservation.cancelledAt.toISOString() } : {}),
  };
}

function serializeSessionParticipant(participant: SessionParticipantView) {
  return {
    id: participant.id,
    name: participant.name,
    kind: participant.kind,
    status: participant.status,
    rank: participant.rank,
    waitlistPosition: participant.waitlistPosition,
  };
}

function serializeWallet(wallet: WalletView) {
  return {
    balance: wallet.balance,
    transactions: wallet.transactions.map((transaction) => ({ ...transaction, createdAt: transaction.createdAt.toISOString() })),
  };
}

function serializeNotification(notification: NotificationView) {
  return { ...notification, createdAt: notification.createdAt.toISOString(), readAt: notification.readAt?.toISOString() ?? null };
}

function serializeMembershipCode(result: MembershipCodeView | MembershipCodeRecordView) {
  return {
    id: result.id,
    code: result.code,
    codePrefix: result.codePrefix,
    grant: result.grant,
    ...("status" in result ? { status: result.status } : {}),
    expiresAt: result.expiresAt?.toISOString() ?? null,
    ...("status" in result
      ? {
          createdAt: result.createdAt.toISOString(),
          redeemedAt: result.redeemedAt?.toISOString() ?? null,
          revokedAt: result.revokedAt?.toISOString() ?? null,
        }
      : {}),
    recipient: result.recipient ?? null,
    emailStatus: result.emailStatus ?? "NOT_REQUESTED",
  };
}

function serializeCompetition(competition: CompetitionView) {
  return {
    ...competition,
    startsAt: competition.startsAt.toISOString(),
    publishedAt: competition.publishedAt?.toISOString() ?? null,
    archivedAt: competition.archivedAt?.toISOString() ?? null,
  };
}

function serializeSignedUpload(upload: SignedUpload) {
  return { ...upload, expiresAt: upload.expiresAt.toISOString() };
}

function serializeCashLedgerEntry(entry: CashLedgerEntryView) {
  return { ...entry, occurredAt: entry.occurredAt.toISOString(), voidedAt: entry.voidedAt?.toISOString() ?? null };
}

function serializeAdminDashboard(view: AdminDashboardView) {
  return {
    ...view,
    accounting: {
      ...view.accounting,
      recentEntries: view.accounting.recentEntries.map(serializeCashLedgerEntry),
    },
    recentSessions: view.recentSessions.map(serializeSession),
    recentCompetitions: view.recentCompetitions.map(serializeCompetition),
  };
}

function serializeAdminAuditLog(log: AdminAuditLogView) {
  return { ...log, createdAt: log.createdAt.toISOString() };
}

function serializeAdminDashboardDetails(view: AdminDashboardDetailsView) {
  return {
    section: view.section,
    users: view.users,
    sessions: view.sessions.map((session) => ({ ...session, startsAt: session.startsAt.toISOString(), endsAt: session.endsAt.toISOString() })),
    reservations: view.reservations.map((reservation) => ({
      ...reservation,
      startsAt: reservation.startsAt.toISOString(),
      endsAt: reservation.endsAt.toISOString(),
      reservedAt: reservation.reservedAt.toISOString(),
      cancelledAt: reservation.cancelledAt?.toISOString() ?? null,
    })),
    penalties: view.penalties.map((penalty) => ({
      ...penalty,
      occurredAt: penalty.occurredAt.toISOString(),
      startAt: penalty.startAt.toISOString(),
      endAt: penalty.endAt.toISOString(),
    })),
  };
}

function serializeAdminSessionDetails(view: AdminSessionDetailsView) {
  return {
    session: serializeSession(view.session),
    reservations: serializeAdminDashboardDetails({ section: "RESERVATIONS", users: [], sessions: [], reservations: view.reservations, penalties: [] }).reservations,
    adminParticipations: view.adminParticipations.map((participation) => ({
      ...participation,
      joinedAt: participation.joinedAt.toISOString(),
      cancelledAt: participation.cancelledAt?.toISOString() ?? null,
    })),
    payments: view.payments.map((payment) => ({ ...payment, createdAt: payment.createdAt.toISOString() })),
    checkIns: view.checkIns.map((checkIn) => ({ ...checkIn, checkedInAt: checkIn.checkedInAt.toISOString() })),
    auditLogs: view.auditLogs.map(serializeAdminAuditLog),
  };
}

function serializeAdminUserActivity(view: AdminUserActivityView) {
  return {
    user: view.user,
    reservations: serializeAdminDashboardDetails({ section: "RESERVATIONS", users: [], sessions: [], reservations: view.reservations, penalties: [] }).reservations,
    payments: view.payments.map((payment) => ({ ...payment, createdAt: payment.createdAt.toISOString() })),
    penalties: view.penalties.map((penalty) => ({
      ...penalty,
      occurredAt: penalty.occurredAt.toISOString(),
      startAt: penalty.startAt.toISOString(),
      endAt: penalty.endAt.toISOString(),
    })),
    walletTransactions: view.walletTransactions.map((transaction) => ({ ...transaction, createdAt: transaction.createdAt.toISOString() })),
    auditLogs: view.auditLogs.map(serializeAdminAuditLog),
  };
}

export async function buildApp({ config, auth, membership, reservations, checkIn, wallet, notifications, competitions, admin, cleanupJob, noShowJob, emailJob, storage, accounting }: AppDependencies): Promise<FastifyInstance> {
  const trustedProxyHops = config.TRUST_PROXY_HOPS ?? (config.NODE_ENV === "production" ? 1 : 0);
  const app = Fastify({
    logger: config.NODE_ENV === "test" ? false : {
      level: "info",
      redact: ["req.headers.authorization", "req.headers.x-internal-job-token", "req.headers.cookie", "res.headers.set-cookie"],
    },
    requestIdHeader: "x-request-id",
    trustProxy: trustedProxyHops > 0 ? (_address, hop) => hop < trustedProxyHops : false,
  });

  await app.register(cookie);
  await app.register(helmet);
  await app.register(cors, { origin: config.FRONTEND_URL, credentials: true });
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });

  app.setNotFoundHandler((request, reply) => reply.status(404).send({
    error: { code: "NOT_FOUND", message: "找不到這個 API 路徑。", details: {}, requestId: request.id },
  }));

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? {},
          requestId: request.id,
        },
      });
    }

    if (error instanceof z.ZodError) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "請求資料格式不正確。",
          details: { issues: error.issues },
          requestId: request.id,
        },
      });
    }

    const rateLimitError = error as { statusCode?: number };
    if (rateLimitError.statusCode === 429) {
      return reply.status(429).send({
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "請求過於頻繁，請稍後再試。",
          details: {},
          requestId: request.id,
        },
      });
    }

    const fastifyValidation = error as { validation?: unknown };
    if (fastifyValidation.validation) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "請求資料格式不正確。",
          details: { issues: fastifyValidation.validation },
          requestId: request.id,
        },
      });
    }

    request.log.error(error);
    return reply.status(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: "系統發生未預期錯誤。",
        details: {},
        requestId: request.id,
      },
    });
  });

  app.get("/api/v1/healthz", async () => ({ status: "ok" }));
  if (config.SERVICE_MODE === "jobs") {
    if (noShowJob) {
      app.post("/internal/jobs/no-show", async (request, reply) => {
        requireInternalJob(request, config);
        return reply.send(await noShowJob());
      });
    }

    if (cleanupJob) {
      app.post("/internal/jobs/cleanup", async (request, reply) => {
        requireInternalJob(request, config);
        return reply.send(await cleanupJob());
      });
    }

    if (emailJob) {
      app.post("/internal/jobs/email", async (request, reply) => {
        requireInternalJob(request, config);
        return reply.send(await emailJob());
      });
    }
  }

  if (config.SERVICE_MODE === "api") {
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
      stateCookie: request.cookies.ncu_mis_oauth_state,
      ...(userAgent ? { userAgent } : {}),
    });
    setSessionCookies(reply, config, result);
    reply.clearCookie("ncu_mis_oauth_state", { path: "/" });
    return reply.redirect(result.redirectTo);
  });

  app.get("/api/v1/me", async (request, reply) => {
    const token = request.cookies[config.SESSION_COOKIE_NAME];
    if (!token) throw authRequiredError();
    const user = await auth.getCurrentUser({ sessionToken: token });
    if (!user) throw authRequiredError();
    return reply.send(user);
  });

  if (membership) {
    app.get("/api/v1/membership", async (request) => {
      const user = await requireUser(request, config, auth);
      const result = await membership.getMembership(user.id);
      return {
        tier: result.tier,
        expiresAt: result.expiresAt?.toISOString() ?? null,
        ...(result.expectedGraduationAt !== undefined ? { expectedGraduationAt: result.expectedGraduationAt?.toISOString() ?? null } : {}),
      };
    });

    app.post("/api/v1/membership/premium-codes/redeem", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      const body = premiumCodeRedeemSchema.parse(request.body);
      const result = await membership.redeem({ userId: user.id, code: body.code });
      return reply.send({
        tier: result.tier,
        expiresAt: result.expiresAt?.toISOString() ?? null,
        ...(result.expectedGraduationAt !== undefined ? { expectedGraduationAt: result.expectedGraduationAt?.toISOString() ?? null } : {}),
      });
    });

    app.get("/api/v1/admin/premium-codes", async (request) => {
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      if (!membership.listCodes) throw new AppError({ statusCode: 501, code: "MEMBERSHIP_CODE_LIST_UNAVAILABLE", message: "入會碼清單功能尚未啟用。" });
      const results = await membership.listCodes({ viewerRole: user.role });
      return results
        .filter((result) => user.role === "SUPER_ADMIN" || result.grant === "PREMIUM_MEMBERSHIP")
        .map(serializeMembershipCode);
    });

    app.post("/api/v1/admin/premium-codes", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const body = premiumCodeCreateSchema.parse(request.body);
      if (body.grant !== "PREMIUM_MEMBERSHIP") requireSuperAdmin(user);
      const result = await membership.createCode({
        createdById: user.id,
        grant: body.grant,
        ...(body.recipientUserId ? { recipientUserId: body.recipientUserId } : {}),
      });
      return reply.status(201).send(serializeMembershipCode(result));
    });

    app.post("/api/v1/admin/premium-codes/batch", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const body = premiumCodeBatchSchema.parse(request.body);
      if (body.grant !== "PREMIUM_MEMBERSHIP") requireSuperAdmin(user);
      if (!membership.createCodes) throw new AppError({ statusCode: 501, code: "MEMBERSHIP_CODE_BATCH_UNAVAILABLE", message: "批次入會碼功能尚未啟用。" });
      const results = await membership.createCodes({
        createdById: user.id,
        grant: body.grant,
        count: body.count,
        ...(body.recipientUserIds ? { recipientUserIds: body.recipientUserIds } : {}),
      });
      return reply.status(201).send(results.map(serializeMembershipCode));
    });

    app.post("/api/v1/admin/premium-codes/:codeId/revoke", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const params = z.object({ codeId: z.string().uuid() }).parse(request.params);
      await membership.revokeCode({ codeId: params.codeId, actorAdminId: user.id });
      return reply.status(204).send();
    });

    app.delete("/api/v1/admin/premium-codes/:codeId", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const params = z.object({ codeId: z.string().uuid() }).parse(request.params);
      if (!membership.deleteCode) throw new AppError({ statusCode: 501, code: "MEMBERSHIP_CODE_DELETE_UNAVAILABLE", message: "入會碼刪除功能尚未啟用。" });
      await membership.deleteCode({ codeId: params.codeId, actorAdminId: user.id });
      return reply.status(204).send();
    });
  }

  if (reservations) {
    app.get("/api/v1/court-sessions", async (request) => {
      const user = await requireUser(request, config, auth);
      void user;
      const query = sessionRangeQuerySchema.parse(request.query ?? {});
      const sessions = await reservations.listSessions({
        ...(query.from ? { from: new Date(query.from) } : {}),
        ...(query.to ? { to: new Date(query.to) } : {}),
      });
      return sessions.map(serializeSession);
    });

    app.get("/api/v1/court-sessions/:id/participants", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request) => {
      const user = await requireUser(request, config, auth);
      void user;
      if (!reservations.listSessionParticipants) {
        throw new AppError({ statusCode: 501, code: "SESSION_PARTICIPANTS_UNAVAILABLE", message: "場次名單功能尚未啟用。" });
      }
      const params = idParamSchema.parse(request.params);
      return {
        sessionId: params.id,
        participants: (await reservations.listSessionParticipants(params.id)).map(serializeSessionParticipant),
      };
    });

    app.get("/api/v1/me/reservations", async (request) => {
      const user = await requireUser(request, config, auth);
      const result = await reservations.listMyReservations(user.id);
      return result.map(serializeReservation);
    });

    app.delete("/api/v1/me/reservations/:reservationId", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      if (!reservations.hideMyReservation) {
        throw new AppError({ statusCode: 501, code: "RESERVATION_HISTORY_UNAVAILABLE", message: "預約紀錄功能尚未啟用。" });
      }
      const params = reservationIdParamSchema.parse(request.params);
      await reservations.hideMyReservation(user.id, params.reservationId);
      return reply.status(204).send();
    });

    app.post("/api/v1/court-sessions/:id/reservations", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      if (isAdminRole(user.role)) {
        throw new AppError({ statusCode: 409, code: "ADMIN_PARTICIPATION_REQUIRED", message: "管理員請使用場次參與功能，不建立一般會員預約。" });
      }
      const params = idParamSchema.parse(request.params);
      const body = reservationCreateSchema.parse(request.body ?? {});
      const result = await reservations.reserve({ userId: user.id, courtSessionId: params.id, paymentPreference: body.paymentPreference });
      return reply.status(201).send(serializeReservation(result));
    });

    app.delete("/api/v1/reservations/:reservationId", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      const params = reservationIdParamSchema.parse(request.params);
      const body = cancelBodySchema.parse(request.body ?? {});
      const result = await reservations.cancel({
        userId: user.id,
        reservationId: params.reservationId,
        ...(body.reason ? { reason: body.reason } : {}),
      });
      return reply.send(serializeReservation(result));
    });

    app.post("/api/v1/admin/court-sessions/:id/participation", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const params = idParamSchema.parse(request.params);
      await reservations.joinAdminParticipation({ courtSessionId: params.id, adminUserId: admin.id });
      return reply.status(204).send();
    });

    app.delete("/api/v1/admin/court-sessions/:id/participation", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const params = idParamSchema.parse(request.params);
      await reservations.cancelAdminParticipation({ courtSessionId: params.id, adminUserId: admin.id });
      return reply.status(204).send();
    });

    app.post("/api/v1/admin/court-sessions", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const body = sessionCreateSchema.parse(request.body);
      const startsAt = new Date(body.startsAt);
      const endsAt = new Date(body.endsAt);
      assertWholeHourSession({ startsAt, endsAt });
      const result = await reservations.createSessions({
        startsAt,
        endsAt,
        courtCount: body.courtCount,
        actorAdminId: user.id,
      });
      return reply.status(201).send(result.map(serializeSession));
    });

    app.post("/api/v1/admin/court-sessions/:id/lock", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const params = idParamSchema.parse(request.params);
      await reservations.lockSession({ courtSessionId: params.id, actorAdminId: user.id });
      return reply.status(204).send();
    });

    app.patch("/api/v1/admin/court-sessions/:id", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const params = idParamSchema.parse(request.params);
      const body = sessionCreateSchema.parse(request.body);
      if (!reservations.updateSession) {
        throw new AppError({ statusCode: 501, code: "SESSION_EDIT_UNAVAILABLE", message: "場次編輯功能尚未啟用。" });
      }
      const result = await reservations.updateSession({
        courtSessionId: params.id,
        startsAt: new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
        courtCount: body.courtCount,
        actorAdminId: admin.id,
      });
      return reply.send(serializeSession(result));
    });

    app.patch("/api/v1/admin/court-sessions/:id/capacity", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const params = idParamSchema.parse(request.params);
      const body = capacitySchema.parse(request.body);
      const result = await reservations.changeCapacity({ courtSessionId: params.id, capacity: body.capacity, actorAdminId: user.id });
      return reply.send(serializeSession(result));
    });

    app.post("/api/v1/admin/court-sessions/:id/cancel", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const params = idParamSchema.parse(request.params);
      const body = cancelBodySchema.parse(request.body ?? {});
      await reservations.cancelSession({
        courtSessionId: params.id,
        actorAdminId: user.id,
        ...(body.reason ? { reason: body.reason } : {}),
      });
      return reply.status(204).send();
    });
  }

  if (checkIn) {
    app.post("/api/v1/admin/check-ins", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      requireAdmin(user);
      const body = checkInBodySchema.parse(request.body);
      const idempotencyHeader = request.headers["idempotency-key"];
      const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
      if (!idempotencyKey) {
        throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      }
      const result = await checkIn.checkIn({
        qrToken: body.qrToken,
        adminUserId: user.id,
        idempotencyKey,
        ...(body.reservationIds ? { reservationIds: body.reservationIds } : {}),
      });
      return reply.send(result);
    });
  }

  if (wallet) {
    app.get("/api/v1/wallet", async (request) => {
      const user = await requireUser(request, config, auth);
      return serializeWallet(await wallet.getWallet(user.id));
    });

    app.get("/api/v1/admin/wallets/:userId", async (request, reply) => {
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const params = walletUserIdParamSchema.parse(request.params);
      return reply.send(serializeWallet(await wallet.getWallet(params.userId, { memberOnly: true })));
    });

    app.post("/api/v1/admin/wallets/topup", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const body = walletBatchTopUpSchema.parse(request.body);
      const idempotencyHeader = request.headers["idempotency-key"];
      const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
      if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      if (!wallet.topUpMany) throw new AppError({ statusCode: 501, code: "WALLET_BATCH_TOPUP_UNAVAILABLE", message: "批次 Token 加值功能尚未啟用。" });
      const results = await wallet.topUpMany({
        userIds: body.userIds,
        operatorAdminId: admin.id,
        amount: body.amount,
        idempotencyKey,
        ...(body.reason ? { reason: body.reason } : {}),
      });
      return reply.send(results.map((result) => ({ userId: result.userId, wallet: serializeWallet(result.wallet) })));
    });

    app.post("/api/v1/admin/wallets/refund", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const body = walletBatchRefundSchema.parse(request.body);
      const idempotencyHeader = request.headers["idempotency-key"];
      const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
      if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      if (!wallet.refundMany) throw new AppError({ statusCode: 501, code: "WALLET_REFUND_UNAVAILABLE", message: "Token 退款功能尚未啟用。" });
      const results = await wallet.refundMany({
        userIds: body.userIds,
        operatorAdminId: admin.id,
        amount: body.amount,
        idempotencyKey,
      });
      return reply.send(results.map((result) => ({ userId: result.userId, wallet: serializeWallet(result.wallet) })));
    });

    app.post("/api/v1/admin/wallets/:userId/topup", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const params = walletUserIdParamSchema.parse(request.params);
      const body = walletTopUpSchema.parse(request.body);
      const idempotencyHeader = request.headers["idempotency-key"];
      const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
      if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      const result = await wallet.topUp({
        userId: params.userId,
        operatorAdminId: admin.id,
        amount: body.amount,
        idempotencyKey,
        ...(body.reason ? { reason: body.reason } : {}),
      });
      return reply.send(serializeWallet(result));
    });
  }

  if (accounting) {
    app.get("/api/v1/admin/accounting/summary", async (request) => {
      const adminUser = await requireUser(request, config, auth);
      requireAdmin(adminUser);
      const query = cashSummaryQuerySchema.parse(request.query ?? {});
      const now = new Date();
      const from = query.from ? new Date(query.from) : new Date(0);
      const to = query.to ? new Date(query.to) : now;
      const result = await accounting.getSummary({ from, to });
      return { ...result, entries: result.entries.map(serializeCashLedgerEntry) };
    });

    app.get("/api/v1/admin/accounting/entries", async (request) => {
      const adminUser = await requireUser(request, config, auth);
      requireAdmin(adminUser);
      const query = cashSummaryQuerySchema.parse(request.query ?? {});
      const now = new Date();
      const from = query.from ? new Date(query.from) : new Date(0);
      const to = query.to ? new Date(query.to) : now;
      const result = await accounting.getSummary({ from, to });
      return result.entries.map(serializeCashLedgerEntry);
    });

    app.post("/api/v1/admin/accounting/entries", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const adminUser = await requireUser(request, config, auth);
      requireAdmin(adminUser);
      const body = cashEntrySchema.parse(request.body);
      const idempotencyHeader = request.headers["idempotency-key"];
      const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
      if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      const result = await accounting.recordCashEntry({
        kind: body.kind,
        amount: body.amount,
        operatorAdminId: adminUser.id,
        idempotencyKey,
        ...(body.userId ? { userId: body.userId } : {}),
        ...(body.description ? { description: body.description } : {}),
        ...(body.occurredAt ? { occurredAt: new Date(body.occurredAt) } : {}),
      });
      return reply.status(201).send(serializeCashLedgerEntry(result));
    });

    app.post("/api/v1/admin/accounting/entries/:entryId/void", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const adminUser = await requireUser(request, config, auth);
      requireAdmin(adminUser);
      const params = z.object({ entryId: z.string().min(1).max(100) }).parse(request.params);
      const body = cashVoidSchema.parse(request.body);
      if (!accounting.voidEntry) throw new AppError({ statusCode: 501, code: "CASH_CORRECTION_UNAVAILABLE", message: "帳務更正功能尚未啟用。" });
      return reply.send(serializeCashLedgerEntry(await accounting.voidEntry({ entryId: params.entryId, actorAdminId: adminUser.id, reason: body.reason })));
    });

    app.post("/api/v1/admin/accounting/entries/:entryId/correct", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const adminUser = await requireUser(request, config, auth);
      requireAdmin(adminUser);
      const params = z.object({ entryId: z.string().min(1).max(100) }).parse(request.params);
      const body = cashCorrectionSchema.parse(request.body);
      const idempotencyHeader = request.headers["idempotency-key"];
      const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
      if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
      if (!accounting.correctEntry) throw new AppError({ statusCode: 501, code: "CASH_CORRECTION_UNAVAILABLE", message: "帳務更正功能尚未啟用。" });
      return reply.send(serializeCashLedgerEntry(await accounting.correctEntry({
        entryId: params.entryId,
        actorAdminId: adminUser.id,
        reason: body.reason,
        replacement: {
          kind: body.kind,
          amount: body.amount,
          operatorAdminId: adminUser.id,
          idempotencyKey,
          ...(body.userId ? { userId: body.userId } : {}),
          ...(body.description ? { description: body.description } : {}),
          ...(body.occurredAt ? { occurredAt: new Date(body.occurredAt) } : {}),
        },
      })));
    });
  }

  if (notifications) {
    app.get("/api/v1/notifications", async (request) => {
      const user = await requireUser(request, config, auth);
      return (await notifications.listForUser(user.id)).map(serializeNotification);
    });

    app.post("/api/v1/notifications/read-all", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      await notifications.markAllRead(user.id);
      return reply.status(204).send();
    });

    app.delete("/api/v1/notifications", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      await notifications.deleteAllForUser(user.id);
      return reply.status(204).send();
    });

    app.post("/api/v1/notifications/:notificationId/read", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      const params = notificationIdParamSchema.parse(request.params);
      await notifications.markRead({ userId: user.id, notificationId: params.notificationId });
      return reply.status(204).send();
    });

    app.delete("/api/v1/notifications/:notificationId", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const user = await requireUser(request, config, auth);
      const params = notificationIdParamSchema.parse(request.params);
      await notifications.deleteForUser({ userId: user.id, notificationId: params.notificationId });
      return reply.status(204).send();
    });

    app.post("/api/v1/admin/notifications", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const body = notificationPublishSchema.parse(request.body);
      const result = await notifications.publish({
        audience: body.audience,
        title: body.title,
        body: body.body,
        important: body.important,
        createdById: admin.id,
        ...(body.individualUserId ? { individualUserId: body.individualUserId } : {}),
        ...(body.individualUserIds ? { individualUserIds: body.individualUserIds } : {}),
        ...(body.courtSessionId ? { courtSessionId: body.courtSessionId } : {}),
      });
      return reply.status(201).send(result);
    });
  }

  if (competitions) {
    app.get("/api/v1/competitions", async () => (await competitions.listPublished()).map(serializeCompetition));

    app.post("/api/v1/admin/competitions", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const body = competitionCreateSchema.parse(request.body);
      const result = await competitions.create({
        title: body.title,
        category: body.category,
        description: body.description,
        startsAt: new Date(body.startsAt),
        publish: body.publish,
        actorAdminId: admin.id,
        ...(body.location ? { location: body.location } : {}),
        ...(body.registrationUrl ? { registrationUrl: body.registrationUrl } : {}),
      });
      return reply.status(201).send(serializeCompetition(result));
    });

    app.post("/api/v1/admin/competitions/:competitionId/archive", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const params = competitionIdParamSchema.parse(request.params);
      await competitions.archive({ competitionId: params.competitionId, actorAdminId: admin.id });
      return reply.status(204).send();
    });

    app.patch("/api/v1/admin/competitions/:competitionId", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const admin = await requireUser(request, config, auth);
      requireAdmin(admin);
      const params = competitionIdParamSchema.parse(request.params);
      const body = competitionCreateSchema.parse(request.body);
      if (!competitions.update) {
        throw new AppError({ statusCode: 501, code: "COMPETITION_EDIT_UNAVAILABLE", message: "比賽公告編輯功能尚未啟用。" });
      }
      const result = await competitions.update({
        competitionId: params.competitionId,
        title: body.title,
        category: body.category,
        description: body.description,
        startsAt: new Date(body.startsAt),
        publish: body.publish,
        actorAdminId: admin.id,
        ...(body.location ? { location: body.location } : {}),
        ...(body.registrationUrl ? { registrationUrl: body.registrationUrl } : {}),
      });
      return reply.send(serializeCompetition(result));
    });
  }

  if (admin) {
    app.get("/api/v1/admin/users", async (request) => {
      const actor = await requireUser(request, config, auth);
      requireAdmin(actor);
      const query = adminUserQuerySchema.parse(request.query ?? {});
      return admin.listUsers(query.search ? { search: query.search } : {});
    });

    app.get("/api/v1/admin/dashboard", async (request) => {
      const actor = await requireUser(request, config, auth);
      requireAdmin(actor);
      return serializeAdminDashboard(await admin.getDashboard({ viewerAdminId: actor.id }));
    });

    app.get("/api/v1/admin/dashboard/details", async (request) => {
      const actor = await requireUser(request, config, auth);
      requireAdmin(actor);
      const query = adminDashboardDetailsQuerySchema.parse(request.query ?? {});
      if (!admin.getDashboardDetails) {
        throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
      }
      return serializeAdminDashboardDetails(await admin.getDashboardDetails({ section: query.section }));
    });

    app.post("/api/v1/admin/penalties/:penaltyId/reset", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const actor = await requireUser(request, config, auth);
      requireAdmin(actor);
      const params = penaltyIdParamSchema.parse(request.params);
      const body = penaltyResetSchema.parse(request.body);
      if (!admin.resetPenalty) {
        throw new AppError({ statusCode: 501, code: "PENALTY_RESET_UNAVAILABLE", message: "Penalty 重置功能尚未啟用。" });
      }
      await admin.resetPenalty({ penaltyId: params.penaltyId, actorAdminId: actor.id, reason: body.reason });
      return reply.status(204).send();
    });

    app.get("/api/v1/admin/court-sessions/:id/details", async (request) => {
      const actor = await requireUser(request, config, auth);
      requireAdmin(actor);
      const params = idParamSchema.parse(request.params);
      if (!admin.getSessionDetails) {
        throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
      }
      return serializeAdminSessionDetails(await admin.getSessionDetails(params.id));
    });

    app.get("/api/v1/admin/users/:userId/activity", async (request) => {
      const actor = await requireUser(request, config, auth);
      requireAdmin(actor);
      const params = userIdParamSchema.parse(request.params);
      if (!admin.getUserActivity) {
        throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
      }
      return serializeAdminUserActivity(await admin.getUserActivity(params.userId));
    });

    app.get("/api/v1/admin/audit-logs", async (request) => {
      const actor = await requireUser(request, config, auth);
      requireAdmin(actor);
      const query = adminAuditLogQuerySchema.parse(request.query ?? {});
      if (!admin.getAuditLogs) {
        throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
      }
      const filters = {
        ...(query.entityType ? { entityType: query.entityType } : {}),
        ...(query.entityId ? { entityId: query.entityId } : {}),
        ...(query.limit ? { limit: query.limit } : {}),
      };
      return (await admin.getAuditLogs(filters)).map(serializeAdminAuditLog);
    });

    app.post("/api/v1/admin/users/:userId/role", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const actor = await requireUser(request, config, auth);
      requireSuperAdmin(actor);
      const params = userIdParamSchema.parse(request.params);
      const body = roleBodySchema.parse(request.body);
      await admin.changeRole({ actorAdminId: actor.id, targetUserId: params.userId, role: body.role });
      return reply.status(204).send();
    });
  }

  if (storage) {
    app.post("/api/v1/admin/competitions/:competitionId/attachment-upload-url", async (request, reply) => {
      await requireCsrf(request, config, auth);
      const adminUser = await requireUser(request, config, auth);
      requireAdmin(adminUser);
      const params = competitionIdParamSchema.parse(request.params);
      const body = uploadRequestSchema.parse(request.body);
      const upload = await storage.createCompetitionUpload({ ...body, competitionId: params.competitionId });
      return reply.send(serializeSignedUpload(upload));
    });
  }

  app.post("/api/v1/auth/logout", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const token = request.cookies[config.SESSION_COOKIE_NAME];
    if (token) await auth.revokeSession({ sessionToken: token });
    clearAuthCookies(reply, config);
    return reply.status(204).send();
  });
  }

  return app;
}
