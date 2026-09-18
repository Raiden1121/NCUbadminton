import { describe, expect, it } from "vitest";
import { getAccountStatus } from "../src/lib/account-status.js";

describe("account status presentation", () => {
  it("shows the admin role with the default Premium membership tier", () => {
    expect(getAccountStatus({
      role: "ADMIN",
      membership: { tier: "NORMAL", expiresAt: null },
    })).toEqual({
      roleLabel: "管理員",
      membershipLabel: "Premium 會員",
      membershipDetail: "依 Portal 會員資格有效",
    });
  });

  it("shows the premium membership expiry for a member", () => {
    expect(getAccountStatus({
      role: "MEMBER",
      membership: { tier: "PREMIUM", expiresAt: "2026-10-15T00:00:00.000Z" },
    })).toMatchObject({ roleLabel: "會員", membershipLabel: "Premium 會員" });
  });

  it("shows Portal as the Premium membership boundary when no expiry is stored", () => {
    expect(getAccountStatus({
      role: "MEMBER",
      membership: { tier: "PREMIUM", expiresAt: null },
    })).toMatchObject({ membershipDetail: "依 Portal 會員資格有效" });
  });
});
