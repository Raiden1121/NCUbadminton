import { parseExpectedGraduationAt } from "../../membership/domain/graduation.js";

export type PortalRecord = Record<string, string>;

export interface PortalIdentityPayload {
  id: string | number | bigint;
  identifier?: string | null;
  chineseName?: string | null;
  studentId?: string | null;
  academyRecords?: unknown;
  facultyRecords?: unknown;
  email?: string | null;
  mobilePhone?: unknown;
  personalId?: unknown;
}

export interface NormalizedPortalIdentity {
  portalId: bigint;
  identifier: string | null;
  chineseName: string | null;
  studentId: string | null;
  academyRecords: PortalRecord | null;
  facultyRecords: PortalRecord | null;
  email: string | null;
  expectedGraduationAt: Date | null;
}

export interface AcademicProfile {
  department: string | null;
  grade: string | null;
}

const ACADEMY_RECORD_KEYS = [
  "name",
  "department",
  "departmentName",
  "dept",
  "deptName",
  "unit",
  "unitName",
  "faculty",
  "facultyName",
  "studySystemNo",
  "degreeKindNo",
  "didGroup",
  "grade",
  "gradeName",
  "year",
  "yearName",
  "classYear",
  "studyYear",
  "yearLevel",
  "studentGrade",
  "gradeNo",
  "grad",
  "graduationDate",
  "graduationAt",
  "expectedGraduationAt",
  "expectedGraduationDate",
  "graduateDate",
  "studentStatus",
] as const;

const FACULTY_RECORD_KEYS = [
  "unit",
  "unitName",
  "department",
  "departmentName",
  "dept",
  "deptName",
  "faculty",
  "facultyName",
  "unitNo",
  "tunitNo",
  "occupation",
  "emTypeNo",
  "esTypeNo",
  "grade",
  "gradeName",
  "year",
  "yearName",
  "classYear",
  "studyYear",
  "yearLevel",
  "studentGrade",
  "gradeNo",
  "grad",
  "graduationDate",
  "graduationAt",
  "expectedGraduationAt",
  "expectedGraduationDate",
  "graduateDate",
] as const;

function optionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function optionalRecordValue(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return optionalString(value);
}

function recordSources(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> => item !== null && typeof item === "object" && !Array.isArray(item));
  }
  return value !== null && typeof value === "object" ? [value as Record<string, unknown>] : [];
}

function pickRecord(value: unknown, keys: readonly string[]): PortalRecord | null {
  const selected: PortalRecord = {};
  for (const source of recordSources(value)) {
    for (const key of keys) {
      if (key in selected) continue;
      const item = optionalRecordValue(source[key]);
      if (item !== null) selected[key] = item;
    }
  }
  return Object.keys(selected).length > 0 ? selected : null;
}

const DEPARTMENT_KEYS = [
  "department",
  "departmentName",
  "dept",
  "deptName",
  "unit",
  "unitName",
  "faculty",
  "facultyName",
  "name",
] as const;

const GRADE_KEYS = [
  "grade",
  "gradeName",
  "year",
  "yearName",
  "classYear",
  "studyYear",
  "yearLevel",
  "studentGrade",
  "gradeNo",
] as const;

function recordValue(value: unknown, keys: readonly string[]): string | null {
  for (const source of recordSources(value)) {
    for (const key of keys) {
      const item = optionalRecordValue(source[key]);
      if (item !== null) return item;
    }
  }
  return null;
}

function gradeFromText(value: string): string | null {
  const match = value.match(/(?:大|碩|博)?[一二三四五六七八九十\d]+年級/u);
  return match?.[0] ?? null;
}

function normalizeGrade(value: string | null): string | null {
  if (value === null) return null;
  return /^\d+$/.test(value) ? `${value} 年級` : value;
}

function departmentFromText(value: string | null): string | null {
  if (value === null) return null;
  const normalized = value.replace(/\s*(?:大|碩|博)?[一二三四五六七八九十\d]+年級.*$/u, "").trim();
  return normalized || value;
}

export function getAcademicProfile(input: { academyRecords?: unknown; facultyRecords?: unknown }): AcademicProfile {
  const sources = [input.facultyRecords, input.academyRecords];
  const department = departmentFromText(sources.map((value) => recordValue(value, DEPARTMENT_KEYS)).find((value): value is string => value !== null) ?? null);
  const directGrade = sources.map((value) => recordValue(value, GRADE_KEYS)).find((value): value is string => value !== null) ?? null;
  const embeddedGrade = sources.flatMap(recordSources)
    .map((source) => Object.values(source).map(optionalRecordValue))
    .flat()
    .map((value) => value === null ? null : gradeFromText(value))
    .find((value): value is string => value !== null) ?? null;
  return { department, grade: normalizeGrade(directGrade ?? embeddedGrade) };
}

function normalizePortalId(value: string | number | bigint): bigint {
  try {
    return BigInt(value);
  } catch {
    throw new Error("Portal identity id must be a valid 64-bit integer");
  }
}

export function normalizePortalIdentity(payload: PortalIdentityPayload): NormalizedPortalIdentity {
  const academyRecords = pickRecord(payload.academyRecords, ACADEMY_RECORD_KEYS);
  const facultyRecords = pickRecord(payload.facultyRecords, FACULTY_RECORD_KEYS);
  const graduationDates = [academyRecords, facultyRecords]
    .map(parseExpectedGraduationAt)
    .filter((date): date is Date => date !== null);
  const expectedGraduationAt = graduationDates.length === 0
    ? null
    : graduationDates.every((date) => date.getTime() === graduationDates[0]!.getTime()) ? graduationDates[0]! : null;
  return {
    portalId: normalizePortalId(payload.id),
    identifier: optionalString(payload.identifier),
    chineseName: optionalString(payload.chineseName),
    studentId: optionalString(payload.studentId),
    academyRecords,
    facultyRecords,
    email: optionalString(payload.email),
    expectedGraduationAt,
  };
}
