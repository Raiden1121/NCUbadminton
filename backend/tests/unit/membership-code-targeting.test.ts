import { describe, expect, it } from "vitest";
import {
  canRedeemMembershipCode,
  formatMembershipCodeEmail,
  validateMembershipCodeRecipients,
} from "../../src/modules/membership/domain/premium-code.js";

describe("targeted membership codes", () => {
  it("requires one distinct normal-member recipient per generated premium code", () => {
    expect(() => validateMembershipCodeRecipients({
      grant: "PREMIUM_MEMBERSHIP",
      count: 2,
      recipientUserIds: ["member-1", "member-1"],
    })).toThrow("Membership code recipients must be distinct");

    expect(() => validateMembershipCodeRecipients({
      grant: "ADMIN_ROLE",
      count: 1,
    })).toThrow("Role membership codes must target designated members");

    expect(() => validateMembershipCodeRecipients({
      grant: "SUPER_ADMIN_ROLE",
      count: 1,
      recipientUserIds: ["member-1"],
    })).not.toThrow();

    expect(() => validateMembershipCodeRecipients({
      grant: "ADMIN_ROLE",
      count: 2,
      recipientUserIds: ["member-1"],
    })).toThrow("Membership code recipient count must match generated code count");
  });

  it("only allows the designated recipient to redeem a targeted code", () => {
    expect(canRedeemMembershipCode({ recipientUserId: "member-1", userId: "member-1" })).toBe(true);
    expect(canRedeemMembershipCode({ recipientUserId: "member-1", userId: "member-2" })).toBe(false);
    expect(canRedeemMembershipCode({ recipientUserId: null, userId: "member-2" })).toBe(true);
  });

  it("formats a code email without requiring plaintext persistence", () => {
    const email = formatMembershipCodeEmail({
      code: "NCU-SECRET",
      expiresAt: new Date("2026-09-23T08:00:00.000Z"),
    });

    expect(email.subject).toContain("入會碼");
    expect(email.body).toContain("NCU-SECRET");
    expect(email.body).toContain("2026-09-23");

    const roleEmail = formatMembershipCodeEmail({
      code: "NCU-ROLE",
      grant: "ADMIN_ROLE",
      expiresAt: new Date("2026-09-23T08:00:00.000Z"),
    });
    expect(roleEmail.subject).toContain("管理員");
    expect(roleEmail.body).toContain("管理員入會碼");
  });
});
