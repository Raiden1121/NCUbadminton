import { AppError } from "../../../lib/errors.js";
import type { UserRole } from "../../auth/domain/roles.js";
import type { CourtSessionPricing } from "../../reservations/domain/pricing.js";
import type { ReservationStatus } from "../../reservations/application/reservation-service.js";

export type AdminRole = UserRole;
export interface AdminDashboardInput {
  viewerAdminId?: string;
}

export interface AdminDashboardView {
  users: { total: number; admins: number; premium: number };
  courtSessions: { open: number; upcoming: number };
  reservations: { confirmed: number; waitlisted: number };
  activePenalties: number;
  pendingOutboxJobs: number;
  accounting: {
    income: number;
    expense: number;
    balance: number;
    recentEntries: Array<{
      id: string;
      kind: "TOKEN_TOPUP" | "TOKEN_REFUND" | "BALL_PURCHASE" | "COURT_RENTAL" | "OTHER_INCOME" | "OTHER_EXPENSE";
      direction: "INCOME" | "EXPENSE";
      amount: number;
      userId: string | null;
      userName: string | null;
      description: string | null;
      occurredAt: Date;
      operatorAdminId: string;
      status: "ACTIVE" | "VOIDED";
      voidedAt: Date | null;
      voidedById: string | null;
      voidReason: string | null;
      replacementOfId: string | null;
    }>;
  };
  recentSessions: Array<{
    id: string;
    startsAt: Date;
    endsAt: Date;
    courtCount: number;
    capacity: number;
    pricing: CourtSessionPricing;
    status: "OPEN" | "CANCELLED";
    adminParticipation?: boolean;
  }>;
  recentCompetitions: Array<{
    id: string;
    title: string;
    category: string;
    description: string;
    startsAt: Date;
    location: string | null;
    registrationUrl: string | null;
    coverObjectPath: string | null;
    publishedAt: Date | null;
    archivedAt: Date | null;
  }>;
}

export interface AdminUserView {
  id: string;
  role: AdminRole;
  membershipTier: "NORMAL" | "PREMIUM";
  displayName: string | null;
  chineseName: string | null;
  studentId: string | null;
  department: string | null;
  grade: string | null;
  email: string | null;
}

export type AdminDashboardDetailSection = "USERS" | "SESSIONS" | "RESERVATIONS" | "PENALTIES";

export interface AdminSessionSummaryView {
  id: string;
  startsAt: Date;
  endsAt: Date;
  courtCount: number;
  capacity: number;
  pricing: CourtSessionPricing;
  status: "OPEN" | "CANCELLED";
}

export interface AdminReservationDetailView {
  id: string;
  userId: string;
  userName: string;
  studentId: string | null;
  sessionId: string;
  startsAt: Date;
  endsAt: Date;
  status: ReservationStatus;
  rank: number | null;
  waitlistPosition: number | null;
  fee: number;
  reservedAt: Date;
  cancelledAt: Date | null;
}

export interface AdminPenaltyDetailView {
  id: string;
  userId: string;
  userName: string;
  studentId: string | null;
  type: "LATE_CANCEL" | "NO_SHOW";
  occurredAt: Date;
  startAt: Date;
  endAt: Date;
}

export interface AdminDashboardDetailsView {
  section: AdminDashboardDetailSection;
  users: AdminUserView[];
  sessions: AdminSessionSummaryView[];
  reservations: AdminReservationDetailView[];
  penalties: AdminPenaltyDetailView[];
}

export interface AdminPaymentView {
  id: string;
  userId: string;
  userName: string;
  reservationIds: string[];
  method: "TOKEN" | "CASH" | "ADMIN_EXEMPT";
  amount: number;
  tokenAmount: number;
  cashAmount: number;
  operatorAdminId: string;
  operatorName: string;
  createdAt: Date;
}

export interface AdminCheckInView {
  id: string;
  reservationId: string;
  userName: string;
  method: "TOKEN" | "CASH" | "ADMIN_EXEMPT" | null;
  amount: number;
  tokenAmount: number;
  cashAmount: number;
  operatorAdminId: string;
  operatorName: string;
  checkedInAt: Date;
}

export interface AdminAdminParticipationView {
  id: string;
  adminUserId: string;
  adminName: string;
  joinedAt: Date;
  cancelledAt: Date | null;
}

export interface AdminAuditLogView {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorAdminId: string | null;
  actorName: string | null;
  before: unknown;
  after: unknown;
  requestId: string | null;
  createdAt: Date;
}

export interface AdminSessionDetailsView {
  session: AdminDashboardView["recentSessions"][number];
  reservations: AdminReservationDetailView[];
  adminParticipations: AdminAdminParticipationView[];
  payments: AdminPaymentView[];
  checkIns: AdminCheckInView[];
  auditLogs: AdminAuditLogView[];
}

export interface AdminWalletTransactionView {
  id: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  type: string;
  reason: string | null;
  createdAt: Date;
}

export interface AdminUserActivityView {
  user: AdminUserView;
  reservations: AdminReservationDetailView[];
  payments: AdminPaymentView[];
  penalties: AdminPenaltyDetailView[];
  walletTransactions: AdminWalletTransactionView[];
  auditLogs: AdminAuditLogView[];
}

export interface AdminStore {
  changeRole(input: { actorAdminId: string; targetUserId: string; role: AdminRole }): Promise<void>;
  getDashboard(input?: AdminDashboardInput): Promise<AdminDashboardView>;
  listUsers(input?: { search?: string }): Promise<AdminUserView[]>;
  getDashboardDetails?(input: { section: AdminDashboardDetailSection }): Promise<AdminDashboardDetailsView>;
  getSessionDetails?(sessionId: string): Promise<AdminSessionDetailsView>;
  getUserActivity?(userId: string): Promise<AdminUserActivityView>;
  getAuditLogs?(input?: { entityType?: string; entityId?: string; limit?: number }): Promise<AdminAuditLogView[]>;
  resetPenalty?(input: { penaltyId: string; actorAdminId: string; reason: string }): Promise<void>;
}

export interface AdminApplication {
  changeRole(input: { actorAdminId: string; targetUserId: string; role: AdminRole }): Promise<void>;
  getDashboard(input?: AdminDashboardInput): Promise<AdminDashboardView>;
  listUsers(input?: { search?: string }): Promise<AdminUserView[]>;
  getDashboardDetails?(input: { section: AdminDashboardDetailSection }): Promise<AdminDashboardDetailsView>;
  getSessionDetails?(sessionId: string): Promise<AdminSessionDetailsView>;
  getUserActivity?(userId: string): Promise<AdminUserActivityView>;
  getAuditLogs?(input?: { entityType?: string; entityId?: string; limit?: number }): Promise<AdminAuditLogView[]>;
  resetPenalty?(input: { penaltyId: string; actorAdminId: string; reason: string }): Promise<void>;
}

export function createAdminApplication(input: { store: AdminStore }): AdminApplication {
  return {
    async changeRole(value) {
      return input.store.changeRole(value);
    },
    getDashboard: (value) => input.store.getDashboard(value),
    listUsers: (value) => input.store.listUsers(value),
    ...(input.store.getDashboardDetails ? { getDashboardDetails: (value: { section: AdminDashboardDetailSection }) => input.store.getDashboardDetails!(value) } : {}),
    ...(input.store.getSessionDetails ? { getSessionDetails: (value: string) => input.store.getSessionDetails!(value) } : {}),
    ...(input.store.getUserActivity ? { getUserActivity: (value: string) => input.store.getUserActivity!(value) } : {}),
    ...(input.store.getAuditLogs ? { getAuditLogs: (value?: { entityType?: string; entityId?: string; limit?: number }) => input.store.getAuditLogs!(value) } : {}),
    ...(input.store.resetPenalty ? { resetPenalty: (value: { penaltyId: string; actorAdminId: string; reason: string }) => input.store.resetPenalty!(value) } : {}),
  };
}
