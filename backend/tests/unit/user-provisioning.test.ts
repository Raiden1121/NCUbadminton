import { describe, expect, it } from "vitest";
import { normalizePortalIdentity } from "../../src/modules/auth/domain/portal-identity.js";
import { provisionPortalUser } from "../../src/modules/auth/application/provision-user.js";

const identity = normalizePortalIdentity({
  id: "100000000000001",
  identifier: "ray",
  chineseName: "陳宇睿",
  studentId: "111403028",
  academyRecords: { name: "資訊管理學系" },
  facultyRecords: null,
  email: "ray@example.edu.tw",
});

describe("provisionPortalUser", () => {
  it("creates a member with NORMAL membership on first Portal login", async () => {
    const calls: string[] = [];
    const store = {
      findByPortalId: async () => null,
      createNormalUser: async (input: unknown) => {
        calls.push("create");
        expect(input).toMatchObject({ identity, role: "MEMBER", membershipTier: "NORMAL" });
        return { id: "user-1", role: "MEMBER" as const, membershipTier: "NORMAL" as const, membershipExpiresAt: null };
      },
      syncExistingUser: async () => {
        throw new Error("must not sync a missing user");
      },
    };

    await expect(provisionPortalUser({ identity, store })).resolves.toEqual({
      id: "user-1",
      role: "MEMBER",
      membershipTier: "NORMAL",
      membershipExpiresAt: null,
      isFirstLogin: true,
    });
    expect(calls).toEqual(["create"]);
  });

  it("syncs an existing account without resetting its role or membership", async () => {
    const existing = {
      id: "user-2",
      role: "ADMIN" as const,
      membershipTier: "PREMIUM" as const,
      membershipExpiresAt: new Date("2030-06-30T00:00:00.000Z"),
    };
    const store = {
      findByPortalId: async () => existing,
      createNormalUser: async () => {
        throw new Error("must not create an existing user");
      },
      syncExistingUser: async (input: unknown) => {
        expect(input).toMatchObject({ userId: "user-2", identity });
        return existing;
      },
    };

    await expect(provisionPortalUser({ identity, store })).resolves.toEqual({
      ...existing,
      isFirstLogin: false,
    });
  });
});
