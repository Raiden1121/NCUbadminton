import {
  apiErrorSchema,
  adminDashboardSchema,
  adminUsersSchema,
  competitionSchema,
  courtSessionSchema,
  meResponseSchema,
  notificationSchema,
  reservationSchema,
  walletResponseSchema,
  type Competition,
  type CourtSession,
  type MeResponse,
  type Notification,
  type Reservation,
  type WalletResponse,
  type AdminDashboard,
  type AdminUser,
  notificationPublishResultSchema,
  type NotificationPublishResult,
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

function csrfHeaders(): HeadersInit {
  const csrfToken = readCookie(csrfCookieName);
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

  if (response.status === 401) return null;
  if (!response.ok) throw await toApiError(response);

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

export async function getMyReservations(baseUrl = configuredBaseUrl()): Promise<Reservation[]> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/me/reservations`, z.array(reservationSchema));
}

export function createReservation(sessionId: string): Promise<Reservation>;
export function createReservation(baseUrl: string, sessionId: string): Promise<Reservation>;
export async function createReservation(baseUrlOrSessionId: string, maybeSessionId?: string): Promise<Reservation> {
  const baseUrl = maybeSessionId ? baseUrlOrSessionId : configuredBaseUrl();
  const sessionId = maybeSessionId ?? baseUrlOrSessionId;
  return sendJson(
    `${normalizeBaseUrl(baseUrl)}/api/v1/court-sessions/${encodeURIComponent(sessionId)}/reservations`,
    reservationSchema,
    { method: "POST" },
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

export async function getNotifications(baseUrl = configuredBaseUrl()): Promise<Notification[]> {
  return getJson(`${normalizeBaseUrl(baseUrl)}/api/v1/notifications`, z.array(notificationSchema));
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const response = await fetch(`${configuredBaseUrl()}/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "POST",
    credentials: "include",
    headers: csrfHeaders(),
  });
  if (!response.ok) throw await toApiError(response);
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

export interface AdminCourtSessionInput {
  startsAt: string;
  endsAt: string;
  courtCount: number;
  capacity: number;
  fee: number;
}

export async function createAdminCourtSession(input: AdminCourtSessionInput, baseUrl = configuredBaseUrl()): Promise<CourtSession> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/court-sessions`, courtSessionSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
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

export type AdminNotificationAudience = "ALL_USERS" | "PREMIUM_MEMBERS" | "NORMAL_MEMBERS" | "INDIVIDUAL";

export interface AdminNotificationInput {
  audience: AdminNotificationAudience;
  individualUserId?: string;
  title: string;
  body: string;
  important: boolean;
}

export async function publishAdminNotification(input: AdminNotificationInput, baseUrl = configuredBaseUrl()): Promise<NotificationPublishResult> {
  return sendJson(`${normalizeBaseUrl(baseUrl)}/api/v1/admin/notifications`, notificationPublishResultSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}
