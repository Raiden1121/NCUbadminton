import { afterEach, describe, expect, it } from "vitest";
import { addIssuedMembershipCodes, clearIssuedMembershipCodes, formatMembershipCodeShareText, getIssuedMembershipCodes } from "../src/lib/membership-code-vault.js";

afterEach(() => clearIssuedMembershipCodes());

describe("membership code vault", () => {
  it("keeps generated codes in SPA memory until explicitly cleared", () => {
    addIssuedMembershipCodes([{ id: "code-1", code: "NCU-ONE", codePrefix: "NCU-ONE", grant: "PREMIUM_MEMBERSHIP", expiresAt: "2026-09-23T00:00:00.000Z", recipient: null, emailStatus: "NOT_REQUESTED" }]);
    expect(getIssuedMembershipCodes()).toHaveLength(1);
    clearIssuedMembershipCodes();
    expect(getIssuedMembershipCodes()).toEqual([]);
  });

  it("formats a copy/share message without exposing internal identifiers", () => {
    expect(formatMembershipCodeShareText({ code: "NCU-ONE", grant: "PREMIUM_MEMBERSHIP", expiresAt: "2026-09-23T00:00:00.000Z" })).toContain("NCU-ONE");
    expect(formatMembershipCodeShareText({ code: "NCU-ONE", grant: "PREMIUM_MEMBERSHIP", expiresAt: "2026-09-23T00:00:00.000Z" })).not.toContain("code-1");
  });
});
