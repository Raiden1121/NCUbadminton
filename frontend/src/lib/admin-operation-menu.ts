export const ADMIN_OPERATION_TABS = [
  { id: "membership-code", label: "產生入會碼" },
  { id: "court-session", label: "新增場次" },
  { id: "token-topup", label: "會員 Token 加值" },
  { id: "cash-accounting", label: "管理記帳" },
  { id: "competition", label: "新增比賽公告" },
  { id: "notification", label: "發布社團通知" },
] as const;

export type AdminOperationId = (typeof ADMIN_OPERATION_TABS)[number]["id"];

export function adminOperationPath(operation: AdminOperationId): string {
  return `/admin/operations?operation=${encodeURIComponent(operation)}`;
}

export function parseAdminOperation(value: string | null | undefined): AdminOperationId {
  const operation = ADMIN_OPERATION_TABS.find((tab) => tab.id === value)?.id;
  return operation ?? "membership-code";
}
