import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";
import { getNotifications } from "../lib/api-client.js";

interface AppShellProps {
  me: MeResponse;
  children: ReactNode;
}

const navigation = [
  { to: "/", label: "總覽", icon: "⌂", end: true },
  { to: "/reservations", label: "場地預約", icon: "▦", end: false },
  { to: "/competitions", label: "比賽公告", icon: "✦", end: false },
  { to: "/wallet", label: "社團錢包", icon: "wallet", end: false },
  { to: "/admin", label: "管理總覽", icon: "▥", end: false, adminOnly: true },
  { to: "/admin/operations", label: "管理操作", icon: "+", end: false, adminOnly: true },
  { to: "/profile", label: "個人資料", icon: "◎", end: false },
];

function NavigationIcon({ icon }: { icon: string }) {
  if (icon === "wallet") {
    return (
      <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
        <path d="M4 7.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2h11" />
        <path d="M3 8.5h15.5a2.5 2.5 0 0 1 0 5H15a2.5 2.5 0 0 1 0-5h3.5" />
        <circle cx="15.5" cy="11" r=".7" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return <span>{icon}</span>;
}

function BellIcon() {
  return (
    <svg className="bell-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
      <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </svg>
  );
}

export function AppShell({ me, children }: AppShellProps) {
  const displayName = me.portal.chineseName || me.portal.identifier || "會員";
  const initials = displayName.slice(0, 1);
  const visibleNavigation = navigation.filter((item) => !item.adminOnly || me.role === "ADMIN");
  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => getNotifications(),
  });
  const unreadCount = notificationsQuery.data?.filter((notification) => notification.readAt === null).length ?? 0;

  return (
    <div className="app-frame">
      <header className="topbar">
        <NavLink className="brand" to="/" aria-label="回到會員平台首頁">
          <span className="brand-mark" aria-hidden="true">
            N
          </span>
          <span>
            <strong>NCU MIS</strong>
            <small>BADMINTON CLUB</small>
          </span>
        </NavLink>

        <div className="topbar-actions">
          <NavLink
            className={({ isActive }) => `notification-link${isActive ? " active" : ""}`}
            to="/notifications"
            aria-label={`社團通知${unreadCount > 0 ? `，${unreadCount} 則未讀` : ""}`}
            title="社團通知"
          >
            <BellIcon />
            {unreadCount > 0 && <span className="notification-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </NavLink>
          <span className="signed-in-name">{displayName}</span>
          <button className="avatar-button" type="button" title="目前登入會員" aria-label={`${displayName} 的帳號`}>
            {initials}
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="sidebar" aria-label="主要導覽">
          <div className="sidebar-intro">
            <span className="eyebrow">MEMBER PORTAL</span>
            <h1>羽球社會員<br />工作台</h1>
            <p>管理預約、資格與社團通知。</p>
          </div>
          <nav className="desktop-nav">
            {visibleNavigation.map((item) => (
              <NavLink
                className={({ isActive }) => `nav-item${isActive ? " nav-item-active" : ""}`}
                end={item.end}
                key={item.to}
                to={item.to}
              >
                <span className="nav-icon" aria-hidden="true"><NavigationIcon icon={item.icon} /></span>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-footer">
            <div className="security-note">
              <span aria-hidden="true">✓</span>
              <p><strong>NCU Portal 已驗證</strong><br />安全登入工作階段</p>
            </div>
          </div>
        </aside>

        <main className="main-content">{children}</main>
      </div>

      <nav className="mobile-nav" aria-label="手機主要導覽">
        {visibleNavigation.map((item) => (
          <NavLink
            className={({ isActive }) => `mobile-nav-item${isActive ? " mobile-nav-item-active" : ""}`}
            end={item.end}
            key={item.to}
            to={item.to}
          >
            <span className="mobile-nav-icon" aria-hidden="true"><NavigationIcon icon={item.icon} /></span>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
