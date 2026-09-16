import type { AdminUser } from "@ncu-mis-badminton/api-contract";

export function toIsoDateTime(value: string): string {
  return new Date(value).toISOString();
}

export function toIsoDate(value: string): string {
  const date = new Date(`${value}T23:59:59.999`);
  if (Number.isNaN(date.getTime())) throw new Error("請選擇有效的比賽日期。");
  return date.toISOString();
}

export function toIsoDateHour(dateValue: string, hourValue: string): string {
  const hour = hourValue.padStart(2, "0");
  const date = new Date(`${dateValue}T${hour}:00:00`);
  if (Number.isNaN(date.getTime())) throw new Error("請選擇有效的日期與整點時間。");
  return date.toISOString();
}

export function formatAdminUserLabel(user: AdminUser): string {
  return user.chineseName || user.displayName || "未命名會員";
}
