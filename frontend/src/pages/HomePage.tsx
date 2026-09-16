import { useQuery } from "@tanstack/react-query";
import type { Notification, Reservation } from "@ncu-mis-badminton/api-contract";
import { Link } from "react-router-dom";
import { BadgeCheck, Bell, CalendarDays, CalendarX, Clock3, ShieldCheck, Trophy, WalletCards } from "lucide-react";
import { getMyReservations, getNotifications, getWallet, listCompetitions } from "../lib/api-client.js";
import { useCurrentUser } from "../lib/current-user.js";
import { getAccountStatus } from "../lib/account-status.js";
import { isAdminRole } from "../lib/roles.js";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric", weekday: "short" });
const timeFormatter = new Intl.DateTimeFormat("zh-TW", { hour: "2-digit", minute: "2-digit" });

function isActiveReservation(reservation: Reservation): boolean {
  return reservation.status === "CONFIRMED" || reservation.status === "WAITLISTED" || reservation.status === "CHECKED_IN";
}

function formatReservationTime(reservation: Reservation): string {
  return `${dateFormatter.format(new Date(reservation.startsAt))} · ${timeFormatter.format(new Date(reservation.startsAt))}–${timeFormatter.format(new Date(reservation.endsAt))}`;
}

function formatToday(): string {
  return new Intl.DateTimeFormat("zh-TW", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(new Date());
}

function startOfCurrentWeek(now: Date): Date {
  const start = new Date(now);
  const day = start.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + mondayOffset);
  start.setHours(0, 0, 0, 0);
  return start;
}

function isUnread(notification: Notification): boolean {
  return notification.readAt === null;
}

export function HomePage() {
  const { data: cached } = useCurrentUser();
  const reservationsQuery = useQuery({ queryKey: ["my-reservations"], queryFn: () => getMyReservations() });
  const walletQuery = useQuery({ queryKey: ["wallet"], queryFn: () => getWallet() });
  const notificationsQuery = useQuery({ queryKey: ["notifications"], queryFn: () => getNotifications() });
  const competitionsQuery = useQuery({ queryKey: ["competitions"], queryFn: () => listCompetitions() });
  const accountStatus = cached ? getAccountStatus(cached) : { roleLabel: "會員", membershipLabel: "會員", membershipDetail: "登入狀態確認中" };
  const displayName = cached?.portal.chineseName || "球友";
  const isAdmin = isAdminRole(cached?.role);
  const now = new Date();
  const weekStart = startOfCurrentWeek(now);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const activeReservations = reservationsQuery.data?.filter(isActiveReservation) ?? [];
  const upcomingReservations = activeReservations.filter((reservation) => new Date(reservation.endsAt) >= now);
  const weekReservations = activeReservations.filter((reservation) => {
    const startsAt = new Date(reservation.startsAt);
    return startsAt >= weekStart && startsAt < weekEnd;
  });
  const waitlistedCount = activeReservations.filter((reservation) => reservation.status === "WAITLISTED").length;
  const notices = notificationsQuery.data?.slice(0, 2) ?? [];

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">{formatToday()}</span>
          <h2>早安，{displayName} <span aria-hidden="true">👋</span></h2>
          <p>準備好今天的練球了嗎？</p>
        </div>
        <Link className="button button-primary heading-action" to="/reservations">＋ 開始預約</Link>
      </section>

      <section className="hero-card">
        <div className="hero-card-copy">
          <span className="card-kicker">{isAdmin ? "ADMIN ACCESS" : "MEMBERSHIP STATUS"}</span>
          <div className="account-status-heading">
            <h3>{isAdmin ? accountStatus.roleLabel : accountStatus.membershipLabel}</h3>
            {isAdmin && <span className="account-role-badge">管理權限</span>}
          </div>
          <p>{isAdmin ? "可管理場次、公告、記帳與會員報到。" : accountStatus.membershipDetail}</p>
          <Link className="text-link" to="/profile">查看會員資料 <span aria-hidden="true">→</span></Link>
        </div>
        <div className="hero-card-badge" aria-hidden="true">
          <span>NCU</span>
          {isAdmin ? <ShieldCheck size={38} strokeWidth={1.6} /> : cached?.membership.tier === "PREMIUM" ? <BadgeCheck size={38} strokeWidth={1.6} /> : <span className="hero-member-mark">M</span>}
          <small>BADMINTON</small>
        </div>
      </section>

      <section className="metric-grid" aria-label="會員摘要">
        <article className="metric-card">
          <span className="metric-icon blue" aria-hidden="true"><CalendarDays size={19} /></span>
          <div><span className="metric-label">本週預約</span><strong>{weekReservations.length}</strong><small>{weekReservations.length ? "已有安排的場次" : "尚未安排場次"}</small></div>
        </article>
        <article className="metric-card">
          <span className="metric-icon orange" aria-hidden="true"><Clock3 size={19} /></span>
          <div><span className="metric-label">候補中</span><strong>{waitlistedCount}</strong><small>{waitlistedCount ? "等待名單中的場次" : "沒有等待中的場次"}</small></div>
        </article>
        <article className="metric-card">
          <span className="metric-icon green" aria-hidden="true"><WalletCards size={19} /></span>
          <div><span className="metric-label">社團錢包</span><strong>{walletQuery.data ? walletQuery.data.balance.toLocaleString("zh-TW") : "—"}</strong><small>{walletQuery.data ? "目前 Token 餘額" : "餘額載入中"}</small></div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel schedule-panel">
          <div className="panel-heading"><div><span className="eyebrow">UPCOMING</span><h3>近期場次</h3></div><Link className="text-link" to="/reservations">查看全部 →</Link></div>
          {upcomingReservations.length === 0 ? <div className="empty-state"><span className="empty-icon" aria-hidden="true"><CalendarX size={24} /></span><strong>目前沒有預約</strong><p>找到喜歡的場次，就從這裡加入吧。</p><Link className="button button-secondary" to="/reservations">瀏覽可預約場次</Link></div> : <div className="home-reservation-list">{upcomingReservations.slice(0, 3).map((reservation) => <div className="home-reservation-item" key={reservation.id}><div><strong>{formatReservationTime(reservation)}</strong><span>{reservation.status === "WAITLISTED" ? `候補第 ${reservation.waitlistPosition ?? "—"} 位` : "已確認"} · NT$ {reservation.fee}</span></div><Link className="text-link" to="/reservations">管理 →</Link></div>)}</div>}
        </article>
        <article className="panel notice-panel">
          <div className="panel-heading"><div><span className="eyebrow">CLUB NEWS</span><h3>社團公告</h3></div><span className="new-badge">NEW</span></div>
          {notices.length === 0 ? <div className="empty-state compact-empty"><span className="empty-icon" aria-hidden="true"><Bell size={24} /></span><strong>目前沒有公告</strong><p>新的社團消息會顯示在這裡。</p></div> : notices.map((notice) => <div className="notice-item" key={notice.id}><span className="notice-date">{dateFormatter.format(new Date(notice.createdAt))}</span><div><strong>{notice.title}</strong><p>{notice.body}</p>{isUnread(notice) && <span className="unread-label">未讀</span>}</div></div>)}
        </article>
      </section>

      <section className="panel competition-preview-panel">
        <div className="panel-heading"><div><span className="eyebrow">UPCOMING EVENTS</span><h3>近期比賽</h3></div><Link className="text-link" to="/competitions">查看全部 →</Link></div>
        {competitionsQuery.data?.length ? competitionsQuery.data.slice(0, 2).map((competition) => (
          <div className="competition-preview-item" key={competition.id}>
            <div><span className="competition-category">{competition.category}</span><strong>{competition.title}</strong><span>{new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric" }).format(new Date(competition.startsAt))}{competition.location ? ` · ${competition.location}` : ""}</span></div>
            {competition.registrationUrl && <a className="text-link" href={competition.registrationUrl} target="_blank" rel="noreferrer">報名 ↗</a>}
          </div>
        )) : <div className="empty-state compact-empty"><span className="empty-icon" aria-hidden="true"><Trophy size={24} /></span><strong>目前沒有比賽公告</strong><p>新的賽事資訊會顯示在這裡。</p></div>}
      </section>
    </div>
  );
}
