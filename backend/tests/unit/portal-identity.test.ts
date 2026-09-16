import { describe, expect, it } from "vitest";
import { getAcademicProfile, normalizePortalIdentity } from "../../src/modules/auth/domain/portal-identity.js";

describe("normalizePortalIdentity", () => {
  it("keeps the selected Portal fields and represents a 64-bit id safely", () => {
    const identity = normalizePortalIdentity({
      id: 9007199254740993n,
      identifier: "ray",
      chineseName: "陳宇睿",
      studentId: null,
      academyRecords: null,
      facultyRecords: { unit: "資訊管理學系", occupation: "student" },
      email: "ray@example.edu.tw",
      mobilePhone: "must-not-be-stored",
      personalId: "must-not-be-stored",
    });

    expect(identity.portalId).toBe(9007199254740993n);
    expect(identity.identifier).toBe("ray");
    expect(identity.chineseName).toBe("陳宇睿");
    expect(identity.studentId).toBeNull();
    expect(identity.academyRecords).toBeNull();
    expect(identity.facultyRecords).toEqual({ unit: "資訊管理學系", occupation: "student" });
    expect(identity.email).toBe("ray@example.edu.tw");
    expect(identity).not.toHaveProperty("mobilePhone");
    expect(identity).not.toHaveProperty("personalId");
  });

  it("allows optional Portal fields to be absent", () => {
    expect(
      normalizePortalIdentity({
        id: "123456789012345",
        identifier: "staff01",
      }),
    ).toMatchObject({
      portalId: 123456789012345n,
      identifier: "staff01",
      chineseName: null,
      studentId: null,
      academyRecords: null,
      facultyRecords: null,
      email: null,
    });
  });

  it("derives department and grade from the selected Portal records", () => {
    expect(getAcademicProfile({
      academyRecords: { grade: "三年級" },
      facultyRecords: { unit: "資訊管理學系" },
    })).toEqual({ department: "資訊管理學系", grade: "三年級" });

    expect(getAcademicProfile({
      academyRecords: { name: "資訊管理學系 三年級甲班" },
      facultyRecords: null,
    })).toEqual({ department: "資訊管理學系", grade: "三年級" });
  });
});
