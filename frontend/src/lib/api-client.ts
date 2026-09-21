import {
  apiErrorSchema,
  adminDashboardSchema,
  adminDashboardDetailsSchema,
  adminAuditLogsSchema,
  adminSessionDetailsSchema,
  adminUserActivitySchema,
  adminUsersSchema,
  competitionSchema,
  courtSessionSchema,
  courtSessionParticipantsSchema,
  meResponseSchema,
  notificationSchema,
  reservationSchema,
  walletResponseSchema,
  type Competition,
  type CourtSession,
  type CourtSessionParticipants,
  type MeResponse,
  type Notification,
  type Reservation,
  type WalletResponse,
  type AdminDashboard,
  type AdminDashboardDetails,
  type AdminAuditLog,
  type AdminSessionDetails,
  type AdminUserActivity,
  type AdminUser,
  notificationPublishResultSchema,
  type NotificationPublishResult,
  membershipCodeResponseSchema,
  membershipCodeResponsesSchema,
  membershipCodeRecordsSchema,
  adminWalletTopUpResultsSchema,
  membershipSummarySchema,
  cashLedgerEntrySchema,
  cashSummarySchema,
  checkInResponseSchema,
  type MembershipCodeResponse,
  type MembershipCodeResponses,
  type MembershipCodeRecords,
  type AdminWalletTopUpResults,
  type MembershipCodeGrant,
  type CashLedgerEntry,
  type CashSummary,
  type CheckInResponse,
} from "@ncu-mis-badminton/api-contract";
import { z } from "zod";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/$/, "");
}

function configuredBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const localFallback = !configured || configured === "http://localhost:3000";

  if (localFallback && typeof window !== "undefined" && window.location.origin) {
    return normalizeBaseUrl(window.location.origin);
  }

  return normalizeBaseUrl(configured ?? "http://localhost:3000");
}

const csrfCookieName = "ncu_mis_csrf";
let csrfTokenFromApi: string | undefined;

function csrfHeaders(): HeadersInit {
  const csrfToken = readCookie(csrfCookieName) ?? csrfTokenFromApi;
  return csrfToken ? { "X-CSRF-Token": csrfToken } : {};
}

async function toApiError(response: Response): Promise<ApiClientError> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(body);
  if (parsed.success) {
    return new ApiClientError(
      response.status,
      parsed.data.error.code,
      parsed.data.error.message,
    );
  }

  return new ApiClientError(response.status, "HTTP_ERROR", "請求無法完成，請稍後再試。");
}

export async function getMe(baseUrl = configuredBaseUrl()): Promise<MeResponse | null> {
  const response = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/me`, {
    credentials: "include",
  });

  if (response.status === 401) {
    csrfTokenFromApi = undefined;
    return null;
  }
  if (!response.ok) throw await toApiError(response);

  csrfTokenFromApi = response.headers.get("x-csrf-token") ?? undefined;
  return meResponseSchema.parse(await response.json());
}

export function getPortalLoginUrl(baseUrl = configuredBaseUrl()): string {
  return `${normalizeBaseUrl(baseUrl)}/api/v1/auth/portal`;
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;

  const prefix = `${name}=`;
  const entry = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : undefined;
}

export async function logout(baseUrl = configuredBaseUrl()): Promise<void> {
  const response = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: csrfHeaders(),
  });

  if (!response.ok) throw await toApiError(response);
  csrfTokenFromApi = undefined;
}

async function getJson<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw await toApiError(response);
  return schema.parse(await response.json());
}

async function sendJson<T>(url: string, schema: z.ZodType<T>, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "include",
    headers: {
      ...csrfHeaders(),
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) throw await toApiError(response);
  return schema.parse(await response.json());
}

async function sendNoContent(url: string, init: RequestInit): Promise<void> {
  const response = await fetch(url, {
    ...init,
    credentials: "include",
    headers: {
      ...csrfHeaders(),
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) throw await toApiError(response);
}

export async function getCourtSessions(
  baseUrl = configuredBaseUrl(),
  range: { from?: string; to?: string } = {},
): Promise<CourtSession[]> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  const query = params.toString();
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/court-sessions${query ? `?${query}` : ""}`;
  return getJson(url, z.array(courtSessionSchema));
}

export async function getSessionParticipants(
  sessionId: string,
  baseUrl = configuredBaseUrl(),
): Promise<CourtSessionParticipants> {
  return getJson(
    `${normalizeBaseUrl(baseUrl)}/api/v1/court-sessions/${encodeURIComponent(sessionId)}/participants`,
    courtSessionParticipantsSchema,
  );
}

export async function getMyReservations(baseUrl = configuredBaseUrl()): Promise<Reservation[]> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/me/reservations`, z.array(reservationSchema));
}

export async function hideReservationRecord(reservationId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/me/reservations/${encodeURIComponent(reservationId)}`, {
    method: "DELETE",
  });
}

export type ReservationPaymentPreference = "TOKEN" | "CASH";

export function createReservation(sessionId: string, paymentPreference: ReservationPaymentPreference): Promise<Reservation>;
export function createReservation(baseUrl: string, sessionId: string, paymentPreference: ReservationPaymentPreference): Promise<Reservation>;
export async function createReservation(
  baseUrlOrSessionId: string,
  sessionIdOrPaymentPreference: string,
  maybePaymentPreference?: ReservationPaymentPreference,
): Promise<Reservation> {
  const hasExplicitBaseUrl = maybePaymentPreference !== undefined;
  const baseUrl = hasExplicitBaseUrl ? baseUrlOrSessionId : configuredBaseUrl();
  const sessionId = hasExplicitBaseUrl ? sessionIdOrPaymentPreference : baseUrlOrSessionId;
  const paymentPreference = hasExplicitBaseUrl ? maybePaymentPreference : sessionIdOrPaymentPreference as ReservationPaymentPreference;
  return sendJson(
    `${normalizeBaseUrl(baseUrl)}/api/v1/court-sessions/${encodeURIComponent(sessionId)}/reservations`,
    reservationSchema,
    {
      method: "POST",
      body: JSON.stringify({ paymentPreference }),
      headers: { "Content-Type": "application/json" },
    },
  );
}

export function cancelReservation(reservationId: string, reason?: string): Promise<Reservation>;
export function cancelReservation(baseUrl: string, reservationId: string, reason?: string): Promise<Reservation>;
export async function cancelReservation(
  baseUrlOrReservationId: string,
  reservationIdOrReason?: string,
  maybeReason?: string,
): Promise<Reservation> {
  const hasExplicitBaseUrl = maybeReason !== undefined || reservationIdOrReason?.startsWith("http");
  const baseUrl = hasExplicitBaseUrl ? baseUrlOrReservationId : configuredBaseUrl();
  const reservationId = hasExplicitBaseUrl ? reservationIdOrReason : baseUrlOrReservationId;
  const reason = hasExplicitBaseUrl ? maybeReason : reservationIdOrReason;
  const body = reason ? JSON.stringify({ reason }) : undefined;
  return sendJson(
    `${normalizeBaseUrl(baseUrl)}/api/v1/reservations/${encodeURIComponent(reservationId ?? "")}`,
    reservationSchema,
    {
      method: "DELETE",
      ...(body ? { body, headers: { "Content-Type": "application/json" } } : {}),
    },
  );
}

export async function getWallet(baseUrl = configuredBaseUrl()): Promise<WalletResponse> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/wallet`, walletResponseSchema);
}

export async function redeemMembershipCode(code: string, baseUrl = configuredBaseUrl()): Promise<z.infer<typeof membershipSummarySchema>> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/membership/premium-codes/redeem`, membershipSummarySchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
}

export async function getNotifications(baseUrl = configuredBaseUrl()): Promise<Notification[]> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/notifications`, z.array(notificationSchema));
}

export async function markNotificationRead(notificationId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "POST",
  });
}

export async function markAllNotificationsRead(baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/notifications/read-all`, {
    method: "POST",
  });
}

export async function deleteNotification(notificationId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/notifications/${encodeURIComponent(notificationId)}`, {
    method: "DELETE",
  });
}

export async function deleteAllNotifications(baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/notifications`, {
    method: "DELETE",
  });
}

export async function listCompetitions(baseUrl = configuredBaseUrl()): Promise<Competition[]> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/competitions`, z.array(competitionSchema));
}

export async function getAdminDashboard(baseUrl = configuredBaseUrl()): Promise<AdminDashboard> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/dashboard`, adminDashboardSchema);
}

export async function getAdminUsers(search = "", baseUrl = configuredBaseUrl()): Promise<AdminUser[]> {
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  const query = params.toString();
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/users${query ? `?${query}` : ""}`, adminUsersSchema);
}

export async function getAdminDashboardDetails(section: "USERS" | "SESSIONS" | "RESERVATIONS" | "PENALTIES", baseUrl = configuredBaseUrl()): Promise<AdminDashboardDetails> {
  const params = new URLSearchParams({ section });
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/dashboard/details?${params.toString()}`, adminDashboardDetailsSchema);
}

export async function getAdminSessionDetails(sessionId: string, baseUrl = configuredBaseUrl()): Promise<AdminSessionDetails> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/court-sessions/${encodeURIComponent(sessionId)}/details`, adminSessionDetailsSchema);
}

export async function getAdminUserActivity(userId: string, baseUrl = configuredBaseUrl()): Promise<AdminUserActivity> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/users/${encodeURIComponent(userId)}/activity`, adminUserActivitySchema);
}

export async function getAdminAuditLogs(
  filters: { entityType?: string; entityId?: string; limit?: number } = {},
  baseUrl = configuredBaseUrl(),
): Promise<AdminAuditLog[]> {
  const params = new URLSearchParams();
  if (filters.entityType) params.set("entityType", filters.entityType);
  if (filters.entityId) params.set("entityId", filters.entityId);
  if (filters.limit) params.set("limit", String(filters.limit));
  const query = params.toString();
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/audit-logs${query ? `?${query}` : ""}`, adminAuditLogsSchema);
}

export async function createAdminMembershipCode(input: { grant: MembershipCodeGrant }, baseUrl = configuredBaseUrl()): Promise<MembershipCodeResponse> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/premium-codes`, membershipCodeResponseSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function createAdminMembershipCodes(input: { grant: MembershipCodeGrant; count: number; recipientUserIds?: string[] }, baseUrl = configuredBaseUrl()): Promise<MembershipCodeResponses> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/premium-codes/batch`, membershipCodeResponsesSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function listAdminMembershipCodes(baseUrl = configuredBaseUrl()): Promise<MembershipCodeRecords> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/premium-codes`, membershipCodeRecordsSchema);
}

export async function deleteAdminMembershipCode(codeId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/premium-codes/${encodeURIComponent(codeId)}`, { method: "DELETE" });
}

export interface AdminCourtSessionInput {
  startsAt: string;
  endsAt: string;
  courtCount: number;
}

export async function createAdminCourtSession(input: AdminCourtSessionInput, baseUrl = configuredBaseUrl()): Promise<CourtSession[]> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/court-sessions`, z.array(courtSessionSchema), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function updateAdminCourtSession(sessionId: string, input: AdminCourtSessionInput, baseUrl = configuredBaseUrl()): Promise<CourtSession> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/court-sessions/${encodeURIComponent(sessionId)}`, courtSessionSchema, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function archiveAdminCourtSession(sessionId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/court-sessions/${encodeURIComponent(sessionId)}/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "管理員封存場次" }),
  });
}

export async function joinAdminCourtSession(sessionId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/court-sessions/${encodeURIComponent(sessionId)}/participation`, {
    method: "POST",
  });
}

export async function cancelAdminCourtSession(sessionId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/court-sessions/${encodeURIComponent(sessionId)}/participation`, {
    method: "DELETE",
  });
}

export interface AdminCompetitionInput {
  title: string;
  category: string;
  description: string;
  startsAt: string;
  location?: string;
  registrationUrl?: string;
  publish: boolean;
}

export async function createAdminCompetition(input: AdminCompetitionInput, baseUrl = configuredBaseUrl()): Promise<Competition> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/competitions`, competitionSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function updateAdminCompetition(competitionId: string, input: AdminCompetitionInput, baseUrl = configuredBaseUrl()): Promise<Competition> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/competitions/${encodeURIComponent(competitionId)}`, competitionSchema, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function archiveAdminCompetition(competitionId: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/competitions/${encodeURIComponent(competitionId)}/archive`, { method: "POST" });
}

export interface AdminWalletTopUpInput {
  amount: number;
  reason?: string;
}

export async function topUpAdminWallet(userId: string, input: AdminWalletTopUpInput, idempotencyKey: string, baseUrl = configuredBaseUrl()): Promise<WalletResponse> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/wallets/${encodeURIComponent(userId)}/topup`, walletResponseSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export interface AdminWalletBatchTopUpInput {
  userIds: string[];
  amount: number;
  reason?: string;
}

export async function topUpAdminWallets(input: AdminWalletBatchTopUpInput, idempotencyKey: string, baseUrl = configuredBaseUrl()): Promise<AdminWalletTopUpResults> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/wallets/topup`, adminWalletTopUpResultsSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export async function getAdminWallet(userId: string, baseUrl = configuredBaseUrl()): Promise<WalletResponse> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/wallets/${encodeURIComponent(userId)}`, walletResponseSchema);
}

export interface AdminWalletBatchRefundInput {
  userIds: string[];
  amount: number;
}

export async function refundAdminWallets(input: AdminWalletBatchRefundInput, idempotencyKey: string, baseUrl = configuredBaseUrl()): Promise<AdminWalletTopUpResults> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/wallets/refund`, adminWalletTopUpResultsSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export type AdminCashLedgerKind = "TOKEN_TOPUP" | "BALL_PURCHASE" | "COURT_RENTAL" | "OTHER_INCOME" | "OTHER_EXPENSE";

export interface AdminCashEntryInput {
  kind: AdminCashLedgerKind;
  amount: number;
  userId?: string;
  description?: string;
  occurredAt?: string;
}

export async function recordAdminCashEntry(input: AdminCashEntryInput, idempotencyKey: string, baseUrl = configuredBaseUrl()): Promise<CashLedgerEntry> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/accounting/entries`, cashLedgerEntrySchema, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export async function voidAdminCashEntry(entryId: string, reason: string, baseUrl = configuredBaseUrl()): Promise<CashLedgerEntry> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/accounting/entries/${encodeURIComponent(entryId)}/void`, cashLedgerEntrySchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
}

export async function resetAdminPenalty(penaltyId: string, reason: string, baseUrl = configuredBaseUrl()): Promise<void> {
  return sendNoContent(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/penalties/${encodeURIComponent(penaltyId)}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
}

export interface AdminCashCorrectionInput extends AdminCashEntryInput {
  reason: string;
}

export async function correctAdminCashEntry(entryId: string, input: AdminCashCorrectionInput, idempotencyKey: string, baseUrl = configuredBaseUrl()): Promise<CashLedgerEntry> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/accounting/entries/${encodeURIComponent(entryId)}/correct`, cashLedgerEntrySchema, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export async function getAdminAccountingSummary(baseUrl = configuredBaseUrl(), range: { from?: string; to?: string } = {}): Promise<CashSummary> {
  const params = new URLSearchParams();
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  const query = params.toString();
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/accounting/summary${query ? `?${query}` : ""}`, cashSummarySchema);
}

export interface AdminCheckInInput {
  qrToken: string;
  reservationIds?: string[];
}

export async function checkInByQr(input: AdminCheckInInput, idempotencyKey: string, baseUrl = configuredBaseUrl()): Promise<CheckInResponse> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/check-ins`, checkInResponseSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export type AdminNotificationAudience = "ALL_USERS" | "PREMIUM_MEMBERS" | "NORMAL_MEMBERS" | "INDIVIDUAL";

export interface AdminNotificationInput {
  audience: AdminNotificationAudience;
  individualUserId?: string;
  individualUserIds?: string[];
  title: string;
  body: string;
  important: boolean;
  sendEmail: boolean;
}

export async function publishAdminNotification(input: AdminNotificationInput, baseUrl = configuredBaseUrl()): Promise<NotificationPublishResult> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/notifications`, notificationPublishResultSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}
