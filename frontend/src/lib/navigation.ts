export interface MobileNavigationItem {
  to: string;
  label: string;
  icon: string;
  end: boolean;
}

const memberNavigation: MobileNavigationItem[] = [
  { to: "/", label: "首頁", icon: "home", end: true },
  { to: "/reservations", label: "場地預約", icon: "calendar", end: false },
  { to: "/wallet", label: "錢包", icon: "wallet", end: false },
  { to: "/profile", label: "個人資料", icon: "user", end: false },
];

const adminNavigation: MobileNavigationItem[] = [
  { to: "/admin", label: "管理總覽", icon: "dashboard", end: true },
  { to: "/admin/operations", label: "管理操作", icon: "settings", end: false },
  { to: "/admin/scan", label: "掃描 QR", icon: "qr", end: false },
  { to: "/profile", label: "個人資料", icon: "user", end: false },
];

export function getMobileNavigation(role: string): MobileNavigationItem[] {
  return role === "ADMIN" || role === "SUPER_ADMIN" ? adminNavigation : memberNavigation;
}

export function getLandingPath(role: string | null | undefined): "/" | "/admin" {
  return isAdminRole(role) ? "/admin" : "/";
}
import { isAdminRole } from "./roles.js";
