import type { MeResponse } from "@ncu-mis-badminton/api-contract";

export interface AccountStatus {
  roleLabel: string;
  membershipLabel: string;
  membershipDetail: string;
}

export function getAccountStatus(me: Pick<MeResponse, "role" | "membership">): AccountStatus {
  if (me.membership.tier === "PREMIUM") {
    const expiry = me.membership.expiresAt
      ? new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" }).format(new Date(me.membership.expiresAt))
      : "未設定到期日";
    return {
      roleLabel: me.role === "ADMIN" ? "管理員" : "會員",
      membershipLabel: "Premium 會員",
      membershipDetail: `有效至 ${expiry}`,
    };
  }
  return {
    roleLabel: me.role === "ADMIN" ? "管理員" : "會員",
    membershipLabel: "一般會員",
    membershipDetail: "可使用社團基本服務",
  };
}
