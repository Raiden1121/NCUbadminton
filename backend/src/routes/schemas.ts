import { z } from "zod";

export const callbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  error: z.string().min(1).optional(),
  error_description: z.string().optional(),
});
// Must be site-relative. A bare leading-slash check accepts "//evil.com" and
// "/\evil.com", which browsers treat as protocol-relative URLs -- an open
// redirect the moment this value is fed into a redirect.
export const returnPathSchema = z
  .string()
  .max(512)
  .regex(/^\/(?![/\\])/, "returnPath must be a site-relative path")
  .optional();
export const premiumCodeRedeemSchema = z.object({ code: z.string().trim().min(1).max(128) });
const premiumCodeCreateBaseSchema = z.object({
  grant: z.enum(["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"]),
  recipientUserId: z.string().uuid().optional(),
});
export const premiumCodeCreateSchema = premiumCodeCreateBaseSchema.superRefine((value, context) => {
  if (value.grant !== "PREMIUM_MEMBERSHIP" && !value.recipientUserId) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["recipientUserId"], message: "管理員角色入會碼必須指定會員。" });
  }
});
export const premiumCodeBatchSchema = premiumCodeCreateBaseSchema.extend({
  count: z.coerce.number().int().min(1).max(50),
  recipientUserIds: z.array(z.string().uuid()).min(1).max(50).optional(),
}).superRefine((value, context) => {
  if (value.grant !== "PREMIUM_MEMBERSHIP" && (!value.recipientUserIds || value.recipientUserIds.length === 0)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["recipientUserIds"], message: "管理員角色入會碼必須指定會員。" });
  }
  if (value.recipientUserId) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["recipientUserId"], message: "批次入會碼請使用 recipientUserIds。" });
  }
});
export const sessionRangeQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});
export const sessionCreateSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  courtCount: z.coerce.number().int().min(1).max(100),
});
export const capacitySchema = z.object({ capacity: z.coerce.number().int().min(1).max(1000) });
export const idParamSchema = z.object({ id: z.string().min(1).max(100) });
export const reservationIdParamSchema = z.object({ reservationId: z.string().min(1).max(100) });
export const cancelBodySchema = z.object({ reason: z.string().trim().max(200).optional() });
export const reservationCreateSchema = z.object({ paymentPreference: z.enum(["TOKEN", "CASH"]) });
export const checkInBodySchema = z.object({
  qrToken: z.string().trim().min(1).max(512),
  reservationIds: z.array(z.string().min(1).max(100)).max(100).optional(),
});
export const walletTopUpSchema = z.object({ amount: z.coerce.number().int().min(1).max(1_000_000), reason: z.string().trim().max(200).optional() });
export const walletBatchTopUpSchema = z.object({
  userIds: z.array(z.string().trim().uuid()).min(1).max(100),
  amount: z.coerce.number().int().min(1).max(1_000_000),
  reason: z.string().trim().max(200).optional(),
}).superRefine((value, context) => {
  if (new Set(value.userIds).size !== value.userIds.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["userIds"], message: "會員不可重複。" });
});
export const walletBatchRefundSchema = z.object({
  userIds: z.array(z.string().trim().uuid()).min(1).max(100),
  amount: z.coerce.number().int().min(1).max(1_000_000),
}).superRefine((value, context) => {
  if (new Set(value.userIds).size !== value.userIds.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["userIds"], message: "會員不可重複。" });
});
export const notificationIdParamSchema = z.object({ notificationId: z.string().min(1).max(100) });
export const notificationPublishSchema = z.object({
  audience: z.enum(["ALL_USERS", "PREMIUM_MEMBERS", "NORMAL_MEMBERS", "SESSION_RESERVERS", "INDIVIDUAL"]),
  individualUserId: z.string().min(1).max(100).optional(),
  individualUserIds: z.array(z.string().min(1).max(100)).min(1).max(100).optional(),
  courtSessionId: z.string().min(1).max(100).optional(),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
  important: z.boolean().default(false),
  sendEmail: z.boolean().default(false),
}).superRefine((value, context) => {
  if (value.individualUserIds && new Set(value.individualUserIds).size !== value.individualUserIds.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["individualUserIds"], message: "會員不可重複。" });
  }
  if (value.individualUserId && value.individualUserIds) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["individualUserIds"], message: "請使用 individualUserIds，不要同時傳送 individualUserId。" });
  }
});
export const competitionCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(20_000),
  startsAt: z.string().datetime({ offset: true }),
  location: z.string().trim().max(200).optional(),
  registrationUrl: z.string().trim().max(2000).optional(),
  publish: z.boolean().default(false),
});
export const competitionIdParamSchema = z.object({ competitionId: z.string().min(1).max(100) });
export const premiumCodeIdParamSchema = z.object({ codeId: z.string().uuid() });
export const userIdParamSchema = z.object({ userId: z.string().min(1).max(100) });
export const walletUserIdParamSchema = z.object({ userId: z.string().uuid() });
export const adminUserQuerySchema = z.object({ search: z.string().trim().max(100).optional() });
export const adminDashboardDetailsQuerySchema = z.object({ section: z.enum(["USERS", "SESSIONS", "RESERVATIONS", "PENALTIES"]) });
export const penaltyIdParamSchema = z.object({ penaltyId: z.string().min(1).max(100) });
export const penaltyResetSchema = z.object({ reason: z.string().trim().min(1).max(500) });
export const adminAuditLogQuerySchema = z.object({
  entityType: z.string().trim().max(100).optional(),
  entityId: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
export const roleBodySchema = z.object({ role: z.enum(["MEMBER", "ADMIN", "SUPER_ADMIN"]) });
export const cashEntrySchema = z.object({
  kind: z.enum(["TOKEN_TOPUP", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"]),
  amount: z.coerce.number().int().min(1).max(1_000_000),
  userId: z.string().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  occurredAt: z.string().datetime({ offset: true }).optional(),
});
export const cashVoidSchema = z.object({ reason: z.string().trim().min(1).max(500) });
export const cashCorrectionSchema = z.object({
  kind: z.enum(["TOKEN_TOPUP", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"]),
  amount: z.coerce.number().int().min(1).max(1_000_000),
  userId: z.string().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  occurredAt: z.string().datetime({ offset: true }).optional(),
  reason: z.string().trim().min(1).max(500),
});
export const cashSummaryQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});
export const entryIdParamSchema = z.object({ entryId: z.string().min(1).max(100) });
export const uploadRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(100),
  sizeBytes: z.coerce.number().int().positive().max(5 * 1024 * 1024),
});
