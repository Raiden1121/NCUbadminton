import { describe, expect, it } from "vitest";
import { apiErrorSchema, meResponseSchema } from "../src/auth.js";

describe("API contracts", () => {
  it("accepts a nullable Portal profile without exposing secrets", () => {
    const result = meResponseSchema.parse({
      id: "user-1",
      role: "MEMBER",
      membership: { tier: "NORMAL", expiresAt: null },
      violationSummary: {
        recentCount: 3,
        noShowCount: 1,
        lateCancelCount: 2,
        activePenaltyEndsAt: null,
      },
      portal: {
        identifier: "ray",
        chineseName: "陳宇睿",
        studentId: null,
        academyRecords: null,
        facultyRecords: null,
        department: null,
        grade: null,
        email: null,
      },
    });

    expect(result.portal.studentId).toBeNull();
    expect(result.portal.department).toBeNull();
    expect(result.portal.grade).toBeNull();
    expect(result.violationSummary).toMatchObject({ noShowCount: 1, lateCancelCount: 2 });
    expect(result).not.toHaveProperty("accessToken");
    expect(result).not.toHaveProperty("avatarUrl");
  });

  it("requires a stable machine-readable error code", () => {
    expect(
      apiErrorSchema.parse({
        error: { code: "AUTH_STATE_INVALID", message: "登入狀態已失效。", requestId: "req-1" },
      }).error.details,
    ).toEqual({});
  });
});
