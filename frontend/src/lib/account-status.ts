import type { MeResponse } from "@ncu-mis-badminton/api-contract";
import { isAdminRole } from "./roles.js";

export interface AccountStatus {
  roleLabel: string;
  membershipLabel: string;
  membershipDetail: string;
}

export function getAccountStatus(me: Pick<MeResponse, "role" | "membership">): AccountStatus {
  if (isAdminRole(me.role) || me.membership.tier === "PREMIUM") {
    const detail = me.membership.expiresAt
      ? `有效至 ${new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" }).format(new Date(me.membership.expiresAt))}`
      : "依 Portal 會員資格有效";
    return {
      roleLabel: isAdminRole(me.role) ? (me.role === "SUPER_ADMIN" ? "最高管理員" : "管理員") : "會員",
      membershipLabel: "Premium 會員",
      membershipDetail: detail,
    };
  }
  return {
    roleLabel: isAdminRole(me.role) ? (me.role === "SUPER_ADMIN" ? "最高管理員" : "管理員") : "會員",
    membershipLabel: "一般會員",
    membershipDetail: "可使用系羽基本服務",
  };
}
