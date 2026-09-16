import { describe, expect, it } from "vitest";
import { createAdminApplication } from "../../src/modules/admin/application/admin-service.js";

describe("admin role service", () => {
  it("delegates role changes with the acting admin identity", async () => {
    let received: { actorAdminId: string; targetUserId: string; role: "MEMBER" | "ADMIN" | "SUPER_ADMIN" } | undefined;
    const service = createAdminApplication({
      store: {
        changeRole: async (input) => { received = input; },
        listUsers: async () => [],
        getDashboard: async () => ({
          users: { total: 0, admins: 0, premium: 0 },
          courtSessions: { open: 0, upcoming: 0 },
          reservations: { confirmed: 0, waitlisted: 0 },
          activePenalties: 0,
          pendingOutboxJobs: 0,
          accounting: { income: 0, expense: 0, balance: 0, recentEntries: [] },
          recentSessions: [],
          recentCompetitions: [],
        }),
      },
    });
    await service.changeRole({ actorAdminId: "admin-1", targetUserId: "user-1", role: "ADMIN" });
    expect(received).toEqual({ actorAdminId: "admin-1", targetUserId: "user-1", role: "ADMIN" });
  });
});
