import type { PortalRecord } from "../../auth/domain/portal-identity.js";

export interface EffectiveMembership {
  tier: "NORMAL" | "PREMIUM";
  expiresAt: Date | null;
}

const GRADUATION_KEYS = [
  "grad",
  "graduationDate",
  "graduationAt",
  "expectedGraduationAt",
  "expectedGraduationDate",
  "graduateDate",
] as const;

function asValidDate(year: number, month: number, day: number): Date | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

function parseDateValue(value: string): Date | null {
  const normalized = value.trim();
  if (!normalized) return null;

  const rocText = normalized.match(/^民國\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (rocText) return asValidDate(Number(rocText[1]) + 1911, Number(rocText[2]), Number(rocText[3]));

  const dateText = normalized.match(/^(\d{2,4})[/-](\d{1,2})[/-](\d{1,2})(?:$|[T\s])/);
  if (!dateText) return null;
  const rawYear = Number(dateText[1]);
  const year = dateText[1]!.length <= 3 ? rawYear + 1911 : rawYear;
  return asValidDate(year, Number(dateText[2]), Number(dateText[3]));
}

export function parseExpectedGraduationAt(records: PortalRecord | null): Date | null {
  if (!records) return null;
  const dates = GRADUATION_KEYS
    .map((key) => records[key])
    .filter((value): value is string => typeof value === "string")
    .map(parseDateValue)
    .filter((value): value is Date => value !== null);
  if (dates.length === 0) return null;
  const first = dates[0]!;
  return dates.every((date) => date.getTime() === first.getTime()) ? first : null;
}

export function effectiveMembership(input: {
  role?: "MEMBER" | "ADMIN" | "SUPER_ADMIN" | undefined;
  tier: "NORMAL" | "PREMIUM";
  premiumExpiresAt: Date | null;
  expectedGraduationAt: Date | null;
  now: Date;
}): EffectiveMembership {
  if (input.role === "ADMIN" || input.role === "SUPER_ADMIN") {
    return { tier: "PREMIUM", expiresAt: null };
  }

  // Portal is the source of truth for whether the account still exists. The
  // Portal API does not provide a reliable graduation date, so local
  // graduation/expiry fields must not deactivate an authenticated Premium
  // member.
  if (input.tier !== "PREMIUM") {
    return { tier: "NORMAL", expiresAt: null };
  }
  return { tier: "PREMIUM", expiresAt: null };
}
