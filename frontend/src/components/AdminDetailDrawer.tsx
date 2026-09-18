import { X } from "lucide-react";
import { useEffect } from "react";
import type { AdminDashboardDetails, AdminSessionDetails } from "@ncu-mis-badminton/api-contract";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric", weekday: "short" });
const timeFormatter = new Intl.DateTimeFormat("zh-TW", { hour: "2-digit", minute: "2-digit" });
const dateTimeFormatter = new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

function formatTimeRange(startsAt: string, endsAt: string): string {
  return `${dateFormatter.format(new Date(startsAt))} · ${timeFormatter.format(new Date(startsAt))}–${timeFormatter.format(new Date(endsAt))}`;
}

function roleLabel(role: string): string {
  return ({ MEMBER: "會員", ADMIN: "管理員", SUPER_ADMIN: "最高管理員" } as Record<string, string>)[role] ?? role;
}

function membershipLabel(user: { role: string; membershipTier: string }): string {
  if (user.role === "ADMIN" || user.role === "SUPER_ADMIN") return roleLabel(user.role);
  return `${roleLabel(user.role)} · ${user.membershipTier === "PREMIUM" ? "Premium" : "一般會員"}`;
}

function reservationStatusLabel(status: string): string {
  return ({ CONFIRMED: "已確認", WAITLISTED: "候補", CANCELLED: "已取消", CHECKED_IN: "已完成", NO_SHOW: "未到場", SESSION_CANCELLED: "場次取消" } as Record<string, string>)[status] ?? status;
}

function paymentMethodLabel(method: string | null): string {
  return ({ TOKEN: "Token", CASH: "現金", ADMIN_EXEMPT: "管理員免費" } as Record<string, string>)[method ?? ""] ?? "尚未付款";
}

type DetailSection = AdminDashboardDetails["section"];

interface AdminDetailDrawerProps {
  section: DetailSection | null;
  details: AdminDashboardDetails | undefined;
  sessionDetails: AdminSessionDetails | undefined;
  isLoading: boolean;
  errorMessage: string | undefined;
  onClose: () => void;
  onResetPenalty?: (penalty: AdminDashboardDetails["penalties"][number]) => void;
}

export function AdminDetailDrawer({ section, details, sessionDetails, isLoading, errorMessage, onClose, onResetPenalty }: AdminDetailDrawerProps) {
  const open = Boolean(section || sessionDetails);
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  const title = sessionDetails
    ? "場次詳細紀錄"
    : section === "USERS" ? "會員詳細資料" : section === "SESSIONS" ? "近期場次明細" : section === "RESERVATIONS" ? "預約詳細資料" : "Penalty 詳細資料";

  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside id="admin-detail-drawer" className="admin-detail-drawer" role="dialog" aria-modal="true" aria-labelledby="admin-detail-title">
        <div className="drawer-heading">
          <div><span className="eyebrow">ADMIN DETAIL</span><h3 id="admin-detail-title">{title}</h3></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="關閉明細"><X size={19} /></button>
        </div>
        {isLoading && <div className="loading-state" role="status">正在載入詳細紀錄…</div>}
        {errorMessage && <div className="inline-error" role="alert">{errorMessage}</div>}
        {!isLoading && !errorMessage && sessionDetails && <SessionDetailContent details={sessionDetails} />}
        {!isLoading && !errorMessage && !sessionDetails && details && <DashboardDetailContent details={details} onResetPenalty={onResetPenalty} />}
      </aside>
    </div>
  );
}

function DashboardDetailContent({ details, onResetPenalty }: { details: AdminDashboardDetails; onResetPenalty: ((penalty: AdminDashboardDetails["penalties"][number]) => void) | undefined }) {
  if (details.section === "USERS") {
    return <div className="drawer-list">{details.users.length === 0 ? <p className="drawer-empty">目前沒有會員資料。</p> : details.users.map((user) => <div className="drawer-list-item" key={user.id}><div><strong>{user.chineseName || user.displayName || "未命名會員"}</strong><span>{membershipLabel(user)}</span><span>科系：{user.department || "未提供"}</span><small>{user.email || "未提供 Email"}</small></div><span className="count-badge">{roleLabel(user.role)}</span></div>)}</div>;
  }
  if (details.section === "RESERVATIONS") {
    return <div className="drawer-list">{details.reservations.length === 0 ? <p className="drawer-empty">目前沒有有效預約或候補。</p> : details.reservations.map((reservation) => <div className="drawer-list-item" key={reservation.id}><div><strong>{reservation.userName}</strong><span>{formatTimeRange(reservation.startsAt, reservation.endsAt)} · {reservationStatusLabel(reservation.status)}</span><small>{reservation.rank ? `第 ${reservation.rank} 順位` : reservation.waitlistPosition ? `候補第 ${reservation.waitlistPosition} 位` : "未排名"} · NT$ {reservation.fee}</small></div><span className="count-badge">{reservationStatusLabel(reservation.status)}</span></div>)}</div>;
  }
  if (details.section === "SESSIONS") {
    return <div className="drawer-list">{details.sessions.length === 0 ? <p className="drawer-empty">目前沒有尚未開始的場次。</p> : details.sessions.map((session) => <div className="drawer-list-item" key={session.id}><div><strong>{formatTimeRange(session.startsAt, session.endsAt)}</strong><span>{session.courtCount} 面場 · 容量 {session.capacity}</span><small>一般 NT$ {session.pricing.normalHourlyFee}／小時 · Premium NT$ {session.pricing.premiumHourlyFee}／小時</small></div><span className="count-badge">{session.status === "OPEN" ? "開放" : "取消"}</span></div>)}</div>;
  }
  return <div className="drawer-list">{details.penalties.length === 0 ? <p className="drawer-empty">目前沒有有效 Penalty。</p> : details.penalties.map((penalty) => <div className="drawer-list-item" key={penalty.id}><div><strong>{penalty.userName}</strong><span>{penalty.type === "NO_SHOW" ? "No-show" : "Late Cancel"} · 建立 {dateTimeFormatter.format(new Date(penalty.occurredAt))}</span><small>處分至 {dateTimeFormatter.format(new Date(penalty.endAt))}</small></div><div className="row-actions"><span className="count-badge count-badge-danger">有效</span>{onResetPenalty && <button className="button button-danger-quiet" type="button" onClick={() => onResetPenalty(penalty)}>重置</button>}</div></div>)}</div>;
}

function SessionDetailContent({ details }: { details: AdminSessionDetails }) {
  const { session, reservations, payments, checkIns, adminParticipations, auditLogs } = details;
  return (
    <div className="drawer-content">
      <div className="drawer-summary"><strong>{formatTimeRange(session.startsAt, session.endsAt)}</strong><span>{session.courtCount} 面場 · 容量 {session.capacity} · 一般 NT$ {session.pricing.normalHourlyFee}／小時 · Premium NT$ {session.pricing.premiumHourlyFee}／小時</span></div>
      <section className="drawer-section"><h4>預約名單 {reservations.length}</h4><div className="drawer-list">{reservations.length === 0 ? <p className="drawer-empty">目前沒有預約紀錄。</p> : reservations.map((reservation) => <div className="drawer-list-item" key={reservation.id}><div><strong>{reservation.userName}</strong><span>{reservationStatusLabel(reservation.status)} · {reservation.rank ? `第 ${reservation.rank} 順位` : reservation.waitlistPosition ? `候補第 ${reservation.waitlistPosition} 位` : "未排名"}</span></div><strong>NT$ {reservation.fee}</strong></div>)}</div></section>
      <section className="drawer-section"><h4>付款與報到</h4><div className="drawer-list">{payments.length === 0 && checkIns.length === 0 ? <p className="drawer-empty">目前沒有付款或報到紀錄。</p> : <>{payments.map((payment) => <div className="drawer-list-item" key={`payment-${payment.id}`}><div><strong>{payment.userName} · {paymentMethodLabel(payment.method)}</strong><span>付款 {dateTimeFormatter.format(new Date(payment.createdAt))} · 操作人 {payment.operatorName}</span></div><strong>NT$ {payment.amount}</strong></div>)}{checkIns.map((checkIn) => <div className="drawer-list-item" key={`checkin-${checkIn.id}`}><div><strong>{checkIn.userName} · 報到</strong><span>{paymentMethodLabel(checkIn.method)} · {dateTimeFormatter.format(new Date(checkIn.checkedInAt))} · 操作人 {checkIn.operatorName}</span></div><strong>NT$ {checkIn.amount}</strong></div>)}</>}</div></section>
      <section className="drawer-section"><h4>管理員參與 {adminParticipations.length}</h4><div className="drawer-list">{adminParticipations.length === 0 ? <p className="drawer-empty">目前沒有管理員參與。</p> : adminParticipations.map((participation) => <div className="drawer-list-item" key={participation.id}><div><strong>{participation.adminName}</strong><span>加入 {dateTimeFormatter.format(new Date(participation.joinedAt))}</span></div><span className="count-badge">{participation.cancelledAt ? "已取消" : "有效"}</span></div>)}</div></section>
      <section className="drawer-section"><h4>稽核 {auditLogs.length}</h4><div className="drawer-list">{auditLogs.length === 0 ? <p className="drawer-empty">目前沒有稽核紀錄。</p> : auditLogs.map((log) => <div className="drawer-list-item" key={log.id}><div><strong>{log.action}</strong><span>{dateTimeFormatter.format(new Date(log.createdAt))} · {log.actorName || "系統"}</span></div><span className="count-badge">{log.entityType}</span></div>)}</div></section>
    </div>
  );
}
