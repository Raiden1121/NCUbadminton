import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";

interface AppShellProps {
  me: MeResponse;
  onLogout: () => void;
  children: ReactNode;
}

const navigation = [
  { to: "/", label: "總覽", icon: "⌂", end: true },
  { to: "/reservations", label: "場地預約", icon: "▦", end: false },
  { to: "/competitions", label: "比賽公告", icon: "✦", end: false },
  { to: "/wallet", label: "社團錢包", icon: "₮", end: false },
  { to: "/notifications", label: "社團通知", icon: "✦", end: false },
  { to: "/admin", label: "管理總覽", icon: "▥", end: false, adminOnly: true },
  { to: "/profile", label: "個人資料", icon: "◎", end: false },
];

export function AppShell({ me, onLogout, children }: AppShellProps) {
  const displayName = me.portal.chineseName || me.portal.identifier || "會員";
  const initials = displayName.slice(0, 1);
  const visibleNavigation = navigation.filter((item) => !item.adminOnly || me.role === "ADMIN");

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
                <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-footer">
            <div className="security-note">
              <span aria-hidden="true">✓</span>
              <p><strong>NCU Portal 已驗證</strong><br />安全登入工作階段</p>
            </div>
            <button className="logout-link" type="button" onClick={onLogout}>登出帳號</button>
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
            <span className="mobile-nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
        <button className="mobile-nav-item" type="button" onClick={onLogout}>
          <span className="mobile-nav-icon" aria-hidden="true">↪</span>
          登出
        </button>
      </nav>
    </div>
  );
}
