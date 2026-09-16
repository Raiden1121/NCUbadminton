import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";
import { Bell, CalendarDays, CircleUserRound, LayoutDashboard, QrCode, Settings2, Trophy, WalletCards, Home, type LucideIcon } from "lucide-react";
import { getNotifications } from "../lib/api-client.js";
import { getMobileNavigation } from "../lib/navigation.js";
import { isAdminRole } from "../lib/roles.js";

interface AppShellProps {
  me: MeResponse;
  children: ReactNode;
}

const navigation = [
  { to: "/", label: "首頁", icon: "home", end: true },
  { to: "/reservations", label: "場地預約", icon: "calendar", end: false },
  { to: "/competitions", label: "比賽公告", icon: "competition", end: false },
  { to: "/wallet", label: "社團錢包", icon: "wallet", end: false },
  { to: "/admin", label: "管理總覽", icon: "dashboard", end: true, adminOnly: true },
  { to: "/admin/operations", label: "管理操作", icon: "settings", end: false, adminOnly: true },
  { to: "/profile", label: "個人資料", icon: "user", end: false },
];

function NavigationIcon({ icon }: { icon: string }) {
  const icons: Record<string, LucideIcon> = {
    home: Home,
    calendar: CalendarDays,
    competition: Trophy,
    wallet: WalletCards,
    dashboard: LayoutDashboard,
    settings: Settings2,
    qr: QrCode,
    user: CircleUserRound,
  };
  const Icon = icons[icon] ?? CircleUserRound;
  return <Icon className="nav-svg" aria-hidden="true" size={21} strokeWidth={1.8} />;
}

export function AppShell({ me, children }: AppShellProps) {
  const displayName = me.portal.chineseName || "會員";
  const initials = me.portal.chineseName?.slice(0, 1);
  const visibleNavigation = navigation.filter((item) => !item.adminOnly || isAdminRole(me.role));
  const mobileNavigation = getMobileNavigation(me.role);
  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => getNotifications(),
  });
  const unreadCount = notificationsQuery.data?.filter((notification) => notification.readAt === null).length ?? 0;

  return (
    <div className="app-frame">
      <header className="topbar">
        <NavLink className="brand" to="/" aria-label="回到會員平台首頁">
          <span className="brand-mark"><img src="/badmin.png" alt="" /></span>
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
            <Bell className="bell-svg" aria-hidden="true" size={21} strokeWidth={1.8} />
            {unreadCount > 0 && <span className="notification-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </NavLink>
          <span className="signed-in-name">{displayName}</span>
          <button className="avatar-button" type="button" title="目前登入會員" aria-label={`${displayName} 的帳號`}>
            {initials ?? <CircleUserRound aria-hidden="true" size={19} strokeWidth={1.8} />}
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
        {mobileNavigation.map((item) => (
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
