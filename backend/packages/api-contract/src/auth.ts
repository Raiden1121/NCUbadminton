import { z } from "zod";

const optionalRecordSchema = z.record(z.unknown()).nullable();

export const portalProfileSchema = z.object({
  identifier: z.string().nullable(),
  chineseName: z.string().nullable(),
  studentId: z.string().nullable(),
  academyRecords: optionalRecordSchema,
  facultyRecords: optionalRecordSchema,
  department: z.string().nullable(),
  grade: z.string().nullable(),
  email: z.string().email().nullable(),
});

export const membershipSummarySchema = z.object({
  tier: z.enum(["NORMAL", "PREMIUM"]),
  expiresAt: z.string().datetime({ offset: true }).nullable(),
  expectedGraduationAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export const violationSummarySchema = z.object({
  recentCount: z.number().int().nonnegative(),
  noShowCount: z.number().int().nonnegative(),
  lateCancelCount: z.number().int().nonnegative(),
  activePenaltyEndsAt: z.string().datetime({ offset: true }).nullable(),
});

export const meResponseSchema = z.object({
  id: z.string(),
  role: z.enum(["MEMBER", "ADMIN", "SUPER_ADMIN"]),
  membership: membershipSummarySchema,
  portal: portalProfileSchema,
  violationSummary: violationSummarySchema.optional(),
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.record(z.unknown()).default({}),
    requestId: z.string().min(1).optional(),
  }),
});

export type MeResponse = z.infer<typeof meResponseSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
