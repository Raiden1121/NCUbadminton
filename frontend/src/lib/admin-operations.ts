import type { AdminUser } from "@ncu-mis-badminton/api-contract";

export function toIsoDateTime(value: string): string {
  return new Date(value).toISOString();
}

export function formatAdminUserLabel(user: AdminUser): string {
  const name = user.chineseName || user.displayName || user.portalIdentifier || "未命名會員";
  return user.portalIdentifier && name !== user.portalIdentifier ? `${name}（${user.portalIdentifier}）` : name;
}
