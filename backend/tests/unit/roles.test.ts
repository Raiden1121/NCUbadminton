import { describe, expect, it } from "vitest";
import {
  canIssueMembershipCode,
  isAdminRole,
  isSuperAdminRole,
  type MembershipCodeGrant,
} from "../../src/modules/auth/domain/roles.js";

describe("role policy", () => {
  it("recognizes both elevated roles as administrators", () => {
    expect(isAdminRole("ADMIN")).toBe(true);
    expect(isAdminRole("SUPER_ADMIN")).toBe(true);
    expect(isAdminRole("MEMBER")).toBe(false);
    expect(isSuperAdminRole("SUPER_ADMIN")).toBe(true);
    expect(isSuperAdminRole("ADMIN")).toBe(false);
  });

  it("allows only the approved code grants for each elevated role", () => {
    const grants: MembershipCodeGrant[] = ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"];
    expect(grants.every((grant) => canIssueMembershipCode("SUPER_ADMIN", grant))).toBe(true);
    expect(canIssueMembershipCode("ADMIN", "PREMIUM_MEMBERSHIP")).toBe(true);
    expect(canIssueMembershipCode("ADMIN", "ADMIN_ROLE")).toBe(false);
    expect(canIssueMembershipCode("ADMIN", "SUPER_ADMIN_ROLE")).toBe(false);
    expect(canIssueMembershipCode("MEMBER", "PREMIUM_MEMBERSHIP")).toBe(false);
  });
});
