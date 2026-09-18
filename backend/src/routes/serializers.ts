import type { MembershipCodeRecordView, MembershipCodeView } from "../modules/membership/application/membership-service.js";
import type { CourtSessionView, ReservationView, SessionParticipantView } from "../modules/reservations/application/reservation-service.js";
import type { WalletView } from "../modules/wallet/application/wallet-service.js";
import type { NotificationView } from "../modules/notifications/application/notification-service.js";
import type { CompetitionView } from "../modules/competition/application/competition-service.js";
import type { SignedUpload } from "../modules/storage/application/storage-service.js";
import type { CashLedgerEntryView } from "../modules/accounting/application/accounting-service.js";
import type {
  AdminAuditLogView,
  AdminDashboardDetailsView,
  AdminDashboardView,
  AdminSessionDetailsView,
  AdminUserActivityView,
} from "../modules/admin/application/admin-service.js";

export function serializeSession(session: CourtSessionView & { adminParticipation?: boolean }) {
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

export function serializeReservation(reservation: ReservationView) {
  return {
    ...reservation,
    startsAt: reservation.startsAt.toISOString(),
    endsAt: reservation.endsAt.toISOString(),
    ...(reservation.cancelledAt ? { cancelledAt: reservation.cancelledAt.toISOString() } : {}),
  };
}

export function serializeSessionParticipant(participant: SessionParticipantView) {
  return {
    id: participant.id,
    name: participant.name,
    kind: participant.kind,
    status: participant.status,
    rank: participant.rank,
    waitlistPosition: participant.waitlistPosition,
  };
}

export function serializeWallet(wallet: WalletView) {
  return {
    balance: wallet.balance,
    transactions: wallet.transactions.map((transaction) => ({ ...transaction, createdAt: transaction.createdAt.toISOString() })),
  };
}

export function serializeNotification(notification: NotificationView) {
  return { ...notification, createdAt: notification.createdAt.toISOString(), readAt: notification.readAt?.toISOString() ?? null };
}

export function serializeMembershipCode(result: MembershipCodeView | MembershipCodeRecordView) {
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

export function serializeCompetition(competition: CompetitionView) {
  return {
    ...competition,
    startsAt: competition.startsAt.toISOString(),
    publishedAt: competition.publishedAt?.toISOString() ?? null,
    archivedAt: competition.archivedAt?.toISOString() ?? null,
  };
}

export function serializeSignedUpload(upload: SignedUpload) {
  return { ...upload, expiresAt: upload.expiresAt.toISOString() };
}

export function serializeCashLedgerEntry(entry: CashLedgerEntryView) {
  return { ...entry, occurredAt: entry.occurredAt.toISOString(), voidedAt: entry.voidedAt?.toISOString() ?? null };
}

export function serializeAdminDashboard(view: AdminDashboardView) {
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

export function serializeAdminAuditLog(log: AdminAuditLogView) {
  return { ...log, createdAt: log.createdAt.toISOString() };
}

export function serializeAdminDashboardDetails(view: AdminDashboardDetailsView) {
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

export function serializeAdminSessionDetails(view: AdminSessionDetailsView) {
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

export function serializeAdminUserActivity(view: AdminUserActivityView) {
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
