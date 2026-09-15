import { describe, expect, it } from "vitest";
import { formatAdminUserLabel, toIsoDateTime } from "../src/lib/admin-operations.js";

describe("admin operation presentation helpers", () => {
  it("converts a local datetime input to an ISO timestamp", () => {
    expect(toIsoDateTime("2026-09-20T18:30")).toBe("2026-09-20T10:30:00.000Z");
  });

  it("uses the member name and Portal identifier for a target selector", () => {
    expect(formatAdminUserLabel({
      id: "user-1",
      role: "MEMBER",
      membershipTier: "NORMAL",
      displayName: null,
      portalIdentifier: "113403537",
      chineseName: "陳宇睿",
      studentId: null,
      email: null,
    })).toBe("陳宇睿（113403537）");
  });
});
