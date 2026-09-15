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
}

const ACADEMY_RECORD_KEYS = [
  "name",
  "studySystemNo",
  "degreeKindNo",
  "didGroup",
  "grad",
  "studentStatus",
] as const;

const FACULTY_RECORD_KEYS = [
  "unit",
  "unitNo",
  "tunitNo",
  "occupation",
  "emTypeNo",
  "esTypeNo",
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
  return {
    portalId: normalizePortalId(payload.id),
    identifier: optionalString(payload.identifier),
    chineseName: optionalString(payload.chineseName),
    studentId: optionalString(payload.studentId),
    academyRecords: pickRecord(payload.academyRecords, ACADEMY_RECORD_KEYS),
    facultyRecords: pickRecord(payload.facultyRecords, FACULTY_RECORD_KEYS),
    email: optionalString(payload.email),
  };
}

