import { AppError } from "../../../lib/errors.js";
import type { CourtSessionPricing } from "../domain/pricing.js";

export type CourtSessionStatus = "OPEN" | "CANCELLED";
export type ReservationStatus = "CONFIRMED" | "WAITLISTED" | "CANCELLED" | "CHECKED_IN" | "NO_SHOW" | "SESSION_CANCELLED";
export type ReservationPaymentPreference = "TOKEN" | "CASH";
export type SessionParticipantKind = "MEMBER" | "ADMIN";
export type SessionParticipantStatus = "CONFIRMED" | "WAITLISTED" | "PARTICIPATING";

export interface SessionParticipantView {
  id: string;
  name: string;
  kind: SessionParticipantKind;
  status: SessionParticipantStatus;
  rank: number | null;
  waitlistPosition: number | null;
}

export interface CourtSessionView {
  id: string;
  startsAt: Date;
  endsAt: Date;
  courtCount: number;
  capacity: number;
  pricing: CourtSessionPricing;
  status: CourtSessionStatus;
}

export interface ReservationView {
  id: string;
  bookingGroupId: string;
  courtSessionId: string;
  status: ReservationStatus;
  rank: number | null;
  waitlistPosition: number | null;
  startsAt: Date;
  endsAt: Date;
  fee: number;
  paymentPreference: ReservationPaymentPreference;
  cancelledAt?: Date;
  qrToken?: string;
}

export interface CourtSessionInput {
  startsAt: Date;
  endsAt: Date;
  courtCount: number;
  actorAdminId?: string;
}

export interface ReservationApplication {
  listSessions(input?: { from?: Date; to?: Date }): Promise<CourtSessionView[]>;
  listSessionParticipants?(courtSessionId: string): Promise<SessionParticipantView[]>;
  listMyReservations(userId: string, now?: Date): Promise<ReservationView[]>;
  hideMyReservation?(userId: string, reservationId: string): Promise<void>;
  createSession(input: CourtSessionInput): Promise<CourtSessionView>;
  createSessions(input: CourtSessionInput): Promise<CourtSessionView[]>;
  reserve(input: { userId: string; courtSessionId: string; paymentPreference: ReservationPaymentPreference }): Promise<ReservationView>;
  cancel(input: { userId: string; reservationId: string; reason?: string }): Promise<ReservationView>;
  joinAdminParticipation(input: { courtSessionId: string; adminUserId: string }): Promise<void>;
  cancelAdminParticipation(input: { courtSessionId: string; adminUserId: string }): Promise<void>;
  lockSession(input: { courtSessionId: string; actorAdminId?: string }): Promise<void>;
  changeCapacity(input: { courtSessionId: string; capacity: number; actorAdminId?: string }): Promise<CourtSessionView>;
  cancelSession(input: { courtSessionId: string; reason?: string; actorAdminId?: string }): Promise<void>;
  updateSession?(input: { courtSessionId: string; startsAt: Date; endsAt: Date; courtCount: number; actorAdminId: string }): Promise<CourtSessionView>;
  expirePastSessions?(input: { now: Date }): Promise<{ scanned: number; changed: number }>;
}

export interface ReservationStore extends ReservationApplication {}

export function createReservationApplication(input: { store: ReservationStore }): ReservationApplication {
  return {
    listSessions: (range) => input.store.listSessions(range),
    ...(input.store.listSessionParticipants ? { listSessionParticipants: (courtSessionId: string) => input.store.listSessionParticipants!(courtSessionId) } : {}),
    listMyReservations: (userId, now) => input.store.listMyReservations(userId, now),
    ...(input.store.hideMyReservation ? { hideMyReservation: (userId: string, reservationId: string) => input.store.hideMyReservation!(userId, reservationId) } : {}),
    createSession: (value) => input.store.createSession(value),
    createSessions: (value) => input.store.createSessions(value),
    reserve: (value) => input.store.reserve(value),
    cancel: (value) => input.store.cancel(value),
    joinAdminParticipation: (value) => input.store.joinAdminParticipation(value),
    cancelAdminParticipation: (value) => input.store.cancelAdminParticipation(value),
    lockSession: (value) => input.store.lockSession(value),
    changeCapacity: (value) => input.store.changeCapacity(value),
    cancelSession: (value) => input.store.cancelSession(value),
    ...(input.store.updateSession ? { updateSession: (value) => input.store.updateSession!(value) } : {}),
    ...(input.store.expirePastSessions ? { expirePastSessions: (value) => input.store.expirePastSessions!(value) } : {}),
  };
}

export function ensurePositiveInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError({ statusCode: 400, code: "RESERVATION_VALUE_INVALID", message: `${field} 必須是正整數。` });
  }
}
