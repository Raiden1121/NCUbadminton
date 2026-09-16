import { describe, expect, it } from "vitest";
import { formatAdminUserLabel, toIsoDate, toIsoDateHour, toIsoDateTime } from "../src/lib/admin-operations.js";

describe("admin operation presentation helpers", () => {
  it("converts a local datetime input to an ISO timestamp", () => {
    expect(toIsoDateTime("2026-09-20T18:30")).toBe("2026-09-20T10:30:00.000Z");
  });

  it("converts a local date and whole-hour input to an ISO timestamp", () => {
    expect(toIsoDateHour("2026-09-20", "18")).toBe("2026-09-20T10:00:00.000Z");
  });

  it("converts a competition calendar date to the end of that local day", () => {
    expect(toIsoDate("2026-09-20")).toBe("2026-09-20T15:59:59.999Z");
  });

  it("does not expose the Portal Identifier in a target selector", () => {
    expect(formatAdminUserLabel({
      id: "user-1",
      role: "MEMBER",
      membershipTier: "NORMAL",
      displayName: null,
      chineseName: "陳宇睿",
      studentId: null,
      department: null,
      grade: null,
      email: null,
    })).toBe("陳宇睿");
  });
});
