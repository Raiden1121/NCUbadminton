import { z } from "zod";

export const courtSessionSchema = z.object({
  id: z.string(),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  courtCount: z.number().int().positive(),
  capacity: z.number().int().positive(),
  pricing: z.object({
    normalHourlyFee: z.number().int().nonnegative(),
    premiumHourlyFee: z.number().int().nonnegative(),
  }),
  status: z.enum(["OPEN", "CANCELLED"]),
  adminParticipation: z.boolean().optional(),
});

export const sessionParticipantSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["MEMBER", "ADMIN"]),
  status: z.enum(["CONFIRMED", "WAITLISTED", "PARTICIPATING"]),
  rank: z.number().int().positive().nullable(),
  waitlistPosition: z.number().int().positive().nullable(),
});

export const courtSessionParticipantsSchema = z.object({
  sessionId: z.string(),
  participants: z.array(sessionParticipantSchema),
});

export const reservationSchema = z.object({
  id: z.string(),
  bookingGroupId: z.string(),
  courtSessionId: z.string(),
  status: z.enum(["CONFIRMED", "WAITLISTED", "CANCELLED", "CHECKED_IN", "NO_SHOW", "SESSION_CANCELLED"]),
  rank: z.number().int().positive().nullable(),
  waitlistPosition: z.number().int().positive().nullable(),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  fee: z.number().int().nonnegative(),
  paymentPreference: z.enum(["TOKEN", "CASH"]),
  cancelledAt: z.string().datetime({ offset: true }).optional(),
  qrToken: z.string().optional(),
});

export const walletTransactionSchema = z.object({
  id: z.string(),
  amount: z.number().int(),
  balanceAfter: z.number().int().nonnegative(),
  type: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true }),
});

export const walletResponseSchema = z.object({ balance: z.number().int().nonnegative(), transactions: z.array(walletTransactionSchema) });

export const notificationSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  important: z.boolean(),
  createdAt: z.string().datetime({ offset: true }),
  readAt: z.string().datetime({ offset: true }).nullable(),
});

export const competitionSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  description: z.string(),
  startsAt: z.string().datetime({ offset: true }),
  location: z.string().nullable(),
  registrationUrl: z.string().url().nullable(),
  coverObjectPath: z.string().nullable(),
  publishedAt: z.string().datetime({ offset: true }).nullable(),
  archivedAt: z.string().datetime({ offset: true }).nullable(),
});

export const checkInResponseSchema = z.object({
  checkInIds: z.array(z.string()),
  method: z.enum(["TOKEN", "CASH", "ADMIN_EXEMPT"]),
  tokenAmount: z.number().int().nonnegative(),
  cashAmount: z.number().int().nonnegative(),
  nextBalance: z.number().int().nonnegative(),
});

export const signedUploadSchema = z.object({
  objectPath: z.string().min(1),
  uploadUrl: z.string().url(),
  expiresAt: z.string().datetime({ offset: true }),
});

export const membershipCodeGrantSchema = z.enum(["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"]);
export const membershipCodeEmailStatusSchema = z.enum(["NOT_REQUESTED", "PENDING", "PROCESSING", "SENT", "FAILED", "SKIPPED_NO_EMAIL"]);
export const membershipCodeRecipientSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string().email().nullable(),
});
export const membershipCodeResponseSchema = z.object({
  id: z.string(),
  code: z.string().min(1),
  codePrefix: z.string().min(1),
  grant: membershipCodeGrantSchema,
  expiresAt: z.string().datetime({ offset: true }),
  recipient: membershipCodeRecipientSchema.nullable(),
  emailStatus: membershipCodeEmailStatusSchema,
});
export const membershipCodeResponsesSchema = z.array(membershipCodeResponseSchema);
export const membershipCodeRecordSchema = z.object({
  id: z.string(),
  code: z.string().nullable(),
  codePrefix: z.string().min(1),
  grant: membershipCodeGrantSchema,
  status: z.enum(["UNUSED", "REDEEMED", "REVOKED"]),
  expiresAt: z.string().datetime({ offset: true }).nullable(),
  createdAt: z.string().datetime({ offset: true }),
  redeemedAt: z.string().datetime({ offset: true }).nullable(),
  revokedAt: z.string().datetime({ offset: true }).nullable(),
  recipient: membershipCodeRecipientSchema.nullable(),
  emailStatus: membershipCodeEmailStatusSchema,
});
export const membershipCodeRecordsSchema = z.array(membershipCodeRecordSchema);

export const adminWalletTopUpResultSchema = z.object({ userId: z.string(), wallet: walletResponseSchema });
export const adminWalletTopUpResultsSchema = z.array(adminWalletTopUpResultSchema);

export const cashLedgerEntrySchema = z.object({
  id: z.string(),
  kind: z.enum(["TOKEN_TOPUP", "TOKEN_REFUND", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"]),
  direction: z.enum(["INCOME", "EXPENSE"]),
  amount: z.number().int().positive(),
  userId: z.string().nullable(),
  userName: z.string().nullable(),
  description: z.string().nullable(),
  occurredAt: z.string().datetime({ offset: true }),
  operatorAdminId: z.string(),
  status: z.enum(["ACTIVE", "VOIDED"]),
  voidedAt: z.string().datetime({ offset: true }).nullable(),
  voidedById: z.string().nullable(),
  voidReason: z.string().nullable(),
  replacementOfId: z.string().nullable(),
});

export const cashSummarySchema = z.object({
  income: z.number().int().nonnegative(),
  expense: z.number().int().nonnegative(),
  balance: z.number().int(),
  entries: z.array(cashLedgerEntrySchema),
});

export const adminDashboardSchema = z.object({
  users: z.object({ total: z.number().int().nonnegative(), admins: z.number().int().nonnegative(), premium: z.number().int().nonnegative() }),
  courtSessions: z.object({ open: z.number().int().nonnegative(), upcoming: z.number().int().nonnegative() }),
  reservations: z.object({ confirmed: z.number().int().nonnegative(), waitlisted: z.number().int().nonnegative() }),
  activePenalties: z.number().int().nonnegative(),
  pendingOutboxJobs: z.number().int().nonnegative(),
  accounting: z.object({
    income: z.number().int().nonnegative(),
    expense: z.number().int().nonnegative(),
    balance: z.number().int(),
    recentEntries: z.array(cashLedgerEntrySchema),
  }),
  recentSessions: z.array(courtSessionSchema),
  recentCompetitions: z.array(competitionSchema),
});

export const adminUserSchema = z.object({
  id: z.string(),
  role: z.enum(["MEMBER", "ADMIN", "SUPER_ADMIN"]),
  membershipTier: z.enum(["NORMAL", "PREMIUM"]),
  displayName: z.string().nullable(),
  chineseName: z.string().nullable(),
  studentId: z.string().nullable(),
  department: z.string().nullable(),
  grade: z.string().nullable(),
  email: z.string().email().nullable(),
});

export const adminUsersSchema = z.array(adminUserSchema);

export const adminReservationDetailSchema = z.object({
  id: z.string(),
  userId: z.string(),
  userName: z.string(),
  studentId: z.string().nullable(),
  sessionId: z.string(),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  status: z.enum(["CONFIRMED", "WAITLISTED", "CANCELLED", "CHECKED_IN", "NO_SHOW", "SESSION_CANCELLED"]),
  rank: z.number().int().positive().nullable(),
  waitlistPosition: z.number().int().positive().nullable(),
  fee: z.number().int().nonnegative(),
  reservedAt: z.string().datetime({ offset: true }),
  cancelledAt: z.string().datetime({ offset: true }).nullable(),
});

export const adminPenaltyDetailSchema = z.object({
  id: z.string(),
  userId: z.string(),
  userName: z.string(),
  studentId: z.string().nullable(),
  type: z.enum(["LATE_CANCEL", "NO_SHOW"]),
  occurredAt: z.string().datetime({ offset: true }),
  startAt: z.string().datetime({ offset: true }),
  endAt: z.string().datetime({ offset: true }),
});

export const adminDashboardDetailsSchema = z.object({
  section: z.enum(["USERS", "SESSIONS", "RESERVATIONS", "PENALTIES"]),
  users: adminUsersSchema,
  sessions: z.array(courtSessionSchema),
  reservations: z.array(adminReservationDetailSchema),
  penalties: z.array(adminPenaltyDetailSchema),
});

export const adminPaymentSchema = z.object({
  id: z.string(),
  userId: z.string(),
  userName: z.string(),
  reservationIds: z.array(z.string()),
  method: z.enum(["TOKEN", "CASH", "ADMIN_EXEMPT"]),
  amount: z.number().int().nonnegative(),
  tokenAmount: z.number().int().nonnegative(),
  cashAmount: z.number().int().nonnegative(),
  operatorAdminId: z.string(),
  operatorName: z.string(),
  createdAt: z.string().datetime({ offset: true }),
});

export const adminCheckInSchema = z.object({
  id: z.string(),
  reservationId: z.string(),
  userName: z.string(),
  method: z.enum(["TOKEN", "CASH", "ADMIN_EXEMPT"]).nullable(),
  amount: z.number().int().nonnegative(),
  tokenAmount: z.number().int().nonnegative(),
  cashAmount: z.number().int().nonnegative(),
  operatorAdminId: z.string(),
  operatorName: z.string(),
  checkedInAt: z.string().datetime({ offset: true }),
});

export const adminParticipationSchema = z.object({
  id: z.string(),
  adminUserId: z.string(),
  adminName: z.string(),
  joinedAt: z.string().datetime({ offset: true }),
  cancelledAt: z.string().datetime({ offset: true }).nullable(),
});

export const adminAuditLogSchema = z.object({
  id: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  actorAdminId: z.string().nullable(),
  actorName: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  requestId: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true }),
});

export const adminSessionDetailsSchema = z.object({
  session: courtSessionSchema,
  reservations: z.array(adminReservationDetailSchema),
  adminParticipations: z.array(adminParticipationSchema),
  payments: z.array(adminPaymentSchema),
  checkIns: z.array(adminCheckInSchema),
  auditLogs: z.array(adminAuditLogSchema),
});

export const adminWalletTransactionSchema = z.object({
  id: z.string(),
  amount: z.number().int(),
  balanceBefore: z.number().int().nonnegative(),
  balanceAfter: z.number().int().nonnegative(),
  type: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true }),
});

export const adminUserActivitySchema = z.object({
  user: adminUserSchema,
  reservations: z.array(adminReservationDetailSchema),
  payments: z.array(adminPaymentSchema),
  penalties: z.array(adminPenaltyDetailSchema),
  walletTransactions: z.array(adminWalletTransactionSchema),
  auditLogs: z.array(adminAuditLogSchema),
});

export const adminAuditLogsSchema = z.array(adminAuditLogSchema);

export const notificationPublishResultSchema = z.object({
  id: z.string(),
  recipientCount: z.number().int().nonnegative(),
});

export type CourtSession = z.infer<typeof courtSessionSchema>;
export type SessionParticipant = z.infer<typeof sessionParticipantSchema>;
export type CourtSessionParticipants = z.infer<typeof courtSessionParticipantsSchema>;
export type Reservation = z.infer<typeof reservationSchema>;
export type WalletResponse = z.infer<typeof walletResponseSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type Competition = z.infer<typeof competitionSchema>;
export type CheckInResponse = z.infer<typeof checkInResponseSchema>;
export type SignedUpload = z.infer<typeof signedUploadSchema>;
export type MembershipCodeGrant = z.infer<typeof membershipCodeGrantSchema>;
export type MembershipCodeEmailStatus = z.infer<typeof membershipCodeEmailStatusSchema>;
export type MembershipCodeRecipient = z.infer<typeof membershipCodeRecipientSchema>;
export type MembershipCodeResponse = z.infer<typeof membershipCodeResponseSchema>;
export type MembershipCodeResponses = z.infer<typeof membershipCodeResponsesSchema>;
export type MembershipCodeRecord = z.infer<typeof membershipCodeRecordSchema>;
export type MembershipCodeRecords = z.infer<typeof membershipCodeRecordsSchema>;
export type AdminWalletTopUpResult = z.infer<typeof adminWalletTopUpResultSchema>;
export type AdminWalletTopUpResults = z.infer<typeof adminWalletTopUpResultsSchema>;
export type CashLedgerEntry = z.infer<typeof cashLedgerEntrySchema>;
export type CashSummary = z.infer<typeof cashSummarySchema>;
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
export type AdminUser = z.infer<typeof adminUserSchema>;
export type AdminDashboardDetails = z.infer<typeof adminDashboardDetailsSchema>;
export type AdminSessionDetails = z.infer<typeof adminSessionDetailsSchema>;
export type AdminUserActivity = z.infer<typeof adminUserActivitySchema>;
export type AdminAuditLog = z.infer<typeof adminAuditLogSchema>;
export type NotificationPublishResult = z.infer<typeof notificationPublishResultSchema>;
