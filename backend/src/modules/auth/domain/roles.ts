export const USER_ROLES = ["MEMBER", "ADMIN", "SUPER_ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const MEMBERSHIP_CODE_GRANTS = ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"] as const;
export type MembershipCodeGrant = (typeof MEMBERSHIP_CODE_GRANTS)[number];

export function isAdminRole(role: string | null | undefined): role is "ADMIN" | "SUPER_ADMIN" {
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

export function isSuperAdminRole(role: string | null | undefined): role is "SUPER_ADMIN" {
  return role === "SUPER_ADMIN";
}

export function canIssueMembershipCode(role: string | null | undefined, grant: MembershipCodeGrant): boolean {
  if (isSuperAdminRole(role)) return true;
  return role === "ADMIN" && grant === "PREMIUM_MEMBERSHIP";
}
