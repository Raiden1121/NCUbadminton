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

const ACADEMY_RECORD_KEYS = [
  "name",
  "studySystemNo",
  "degreeKindNo",
  "didGroup",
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
  "unitNo",
  "tunitNo",
  "occupation",
  "emTypeNo",
  "esTypeNo",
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

function pickRecord(value: unknown, keys: readonly string[]): PortalRecord | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;

  const source = value as Record<string, unknown>;
  const selected: PortalRecord = {};
  for (const key of keys) {
    const item = optionalString(source[key]);
    if (item !== null) selected[key] = item;
  }
  return Object.keys(selected).length > 0 ? selected : null;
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
