import { AppError } from "../../../lib/errors.js";

export type AdminRole = "MEMBER" | "ADMIN";

export interface AdminDashboardView {
  users: { total: number; admins: number; premium: number };
  courtSessions: { open: number; upcoming: number };
  reservations: { confirmed: number; waitlisted: number };
  activePenalties: number;
  pendingOutboxJobs: number;
}

export interface AdminUserView {
  id: string;
  role: AdminRole;
  membershipTier: "NORMAL" | "PREMIUM";
  displayName: string | null;
  portalIdentifier: string | null;
  chineseName: string | null;
  studentId: string | null;
  email: string | null;
}

export interface AdminStore {
  changeRole(input: { actorAdminId: string; targetUserId: string; role: AdminRole }): Promise<void>;
  getDashboard(): Promise<AdminDashboardView>;
  listUsers(input?: { search?: string }): Promise<AdminUserView[]>;
}

export interface AdminApplication {
  changeRole(input: { actorAdminId: string; targetUserId: string; role: AdminRole }): Promise<void>;
  getDashboard(): Promise<AdminDashboardView>;
  listUsers(input?: { search?: string }): Promise<AdminUserView[]>;
}

export function createAdminApplication(input: { store: AdminStore }): AdminApplication {
  return {
    async changeRole(value) {
      if (value.actorAdminId === value.targetUserId && value.role === "MEMBER") {
        throw new AppError({ statusCode: 409, code: "SELF_DEMOTION_NOT_ALLOWED", message: "不能移除目前唯一管理員的權限。" });
      }
      return input.store.changeRole(value);
    },
    getDashboard: () => input.store.getDashboard(),
    listUsers: (value) => input.store.listUsers(value),
  };
}
