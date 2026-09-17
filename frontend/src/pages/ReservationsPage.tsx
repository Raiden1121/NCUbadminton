import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CourtSession, Reservation } from "@ncu-mis-badminton/api-contract";
import { ApiClientError, cancelReservation, createReservation, getCourtSessions, getMyReservations, type ReservationPaymentPreference } from "../lib/api-client.js";
import { ReservationPaymentDialog } from "../components/ReservationPaymentDialog.js";
import { ReservationQrDialog } from "../components/ReservationQrDialog.js";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  month: "numeric",
  day: "numeric",
  weekday: "short",
});
const timeFormatter = new Intl.DateTimeFormat("zh-TW", {
  hour: "2-digit",
  minute: "2-digit",
});

function formatSessionTime(session: CourtSession): string {
  return `${dateFormatter.format(new Date(session.startsAt))} · ${timeFormatter.format(new Date(session.startsAt))}–${timeFormatter.format(new Date(session.endsAt))}`;
}

function formatReservationTime(reservation: Reservation): string {
  return `${dateFormatter.format(new Date(reservation.startsAt))} · ${timeFormatter.format(new Date(reservation.startsAt))}–${timeFormatter.format(new Date(reservation.endsAt))}`;
}

function formatFee(fee: number): string {
  return fee === 0 ? "免費" : `NT$ ${fee}`;
}

function activeReservationForSession(reservations: Reservation[] | undefined, sessionId: string): Reservation | undefined {
  return reservations?.find(
    (reservation) =>
      reservation.courtSessionId === sessionId &&
      (reservation.status === "CONFIRMED" || reservation.status === "WAITLISTED"),
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return "資料載入失敗，請稍後再試。";
}

function reservationStatusLabel(reservation: Reservation): string {
  if (reservation.status === "WAITLISTED") {
    return reservation.waitlistPosition ? `候補第 ${reservation.waitlistPosition} 位` : "候補中";
  }
  return reservation.status === "CHECKED_IN" ? "已報到" : "已確認";
}

export function ReservationsPage() {
  const queryClient = useQueryClient();
  const [paymentSession, setPaymentSession] = useState<CourtSession | null>(null);
  const [qrReservation, setQrReservation] = useState<Reservation | null>(null);
  const sessionsQuery = useQuery({
    queryKey: ["court-sessions"],
    queryFn: () => getCourtSessions(),
  });
  const reservationsQuery = useQuery({
    queryKey: ["my-reservations"],
    queryFn: () => getMyReservations(),
  });
  const reserveMutation = useMutation({
    mutationFn: ({ sessionId, paymentPreference }: { sessionId: string; paymentPreference: ReservationPaymentPreference }) => createReservation(sessionId, paymentPreference),
    onSuccess: async (reservation) => {
      setPaymentSession(null);
      setQrReservation(reservation);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["court-sessions"] }),
        queryClient.invalidateQueries({ queryKey: ["my-reservations"] }),
      ]);
    },
  });
  const cancelMutation = useMutation({
    mutationFn: (reservationId: string) => cancelReservation(reservationId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["court-sessions"] }),
        queryClient.invalidateQueries({ queryKey: ["my-reservations"] }),
      ]);
    },
  });
  const activeReservations = reservationsQuery.data?.filter(
    (reservation) => reservation.status === "CONFIRMED" || reservation.status === "WAITLISTED",
  ) ?? [];

  function reserve(session: CourtSession, paymentPreference: ReservationPaymentPreference) {
    reserveMutation.mutate({ sessionId: session.id, paymentPreference });
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">COURT RESERVATION</span>
          <h2>場地預約</h2>
          <p>選擇場次加入名單；開場前一小時會固定當下排名。</p>
        </div>
      </section>

      {reserveMutation.isError && <div className="inline-error" role="alert">{errorMessage(reserveMutation.error)}</div>}
      {cancelMutation.isError && <div className="inline-error" role="alert">{errorMessage(cancelMutation.error)}</div>}

      {activeReservations.length > 0 && (
        <section className="panel reservation-list-panel">
          <div className="panel-heading">
            <div><span className="eyebrow">MY BOOKINGS</span><h3>我的預約</h3></div>
            <span className="count-badge">{activeReservations.length} 筆</span>
          </div>
          <div className="my-reservation-list">
            {activeReservations.map((reservation) => (
              <div className="my-reservation-item" key={reservation.id}>
                <div>
                  <strong>{formatReservationTime(reservation)}</strong>
                  <span>{reservationStatusLabel(reservation)} · {formatFee(reservation.fee)} · {reservation.paymentPreference === "CASH" ? "現金付款" : "Token 付款"}</span>
                </div>
                <div className="reservation-actions">
                  {reservation.qrToken && <button className="button button-secondary" type="button" onClick={() => setQrReservation(reservation)}>顯示 QR</button>}
                  <button className="button button-quiet" type="button" disabled={cancelMutation.isPending} onClick={() => cancelMutation.mutate(reservation.id)}>
                    {cancelMutation.isPending ? "處理中…" : "取消"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel sessions-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">OPEN SESSIONS</span><h3>可預約場次</h3></div>
          {sessionsQuery.data && <span className="count-badge">{sessionsQuery.data.length} 場</span>}
        </div>

        {sessionsQuery.isPending && <div className="loading-state" role="status">正在載入場次…</div>}
        {sessionsQuery.isError && <div className="empty-state compact-empty"><strong>{errorMessage(sessionsQuery.error)}</strong><button className="button button-secondary" type="button" onClick={() => void sessionsQuery.refetch()}>重新載入</button></div>}
        {sessionsQuery.isSuccess && sessionsQuery.data.length === 0 && (
          <div className="empty-state compact-empty"><span className="empty-icon" aria-hidden="true">▱</span><strong>目前沒有開放場次</strong><p>管理員建立場次後，會在這裡顯示。</p></div>
        )}
        {sessionsQuery.isSuccess && sessionsQuery.data.length > 0 && (
          <div className="session-grid">
            {sessionsQuery.data.map((session) => {
              const reservation = activeReservationForSession(reservationsQuery.data, session.id);
              return (
                <article className="session-card" key={session.id}>
                  <div className="session-card-top"><span className="session-date">{formatSessionTime(session)}</span><span className="open-badge">開放中</span></div>
                  <h4>{session.courtCount} 面場地</h4>
                  <div className="session-meta"><span>名額 {session.capacity} 人</span><span>一般 NT$ {session.pricing.normalHourlyFee}／小時 · Premium NT$ {session.pricing.premiumHourlyFee}／小時</span></div>
                  <button
                    className={`button ${reservation ? "button-secondary" : "button-primary"} button-wide`}
                    type="button"
                    disabled={Boolean(reservation) || reserveMutation.isPending}
                    onClick={() => setPaymentSession(session)}
                  >
                    {reservation ? reservationStatusLabel(reservation) : "加入預約"}
                  </button>
                  {reservation?.qrToken && <button className="button button-quiet button-wide" type="button" onClick={() => setQrReservation(reservation)}>查看報到 QR</button>}
                </article>
              );
            })}
          </div>
        )}
      </section>
      {paymentSession && <ReservationPaymentDialog pending={reserveMutation.isPending} onConfirm={(paymentPreference) => reserve(paymentSession, paymentPreference)} onClose={() => setPaymentSession(null)} />}
      {qrReservation && <ReservationQrDialog reservation={qrReservation} onClose={() => setQrReservation(null)} />}
    </div>
  );
}
