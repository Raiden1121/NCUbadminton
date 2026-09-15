import { z } from "zod";

export const courtSessionSchema = z.object({
  id: z.string(),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  courtCount: z.number().int().positive(),
  capacity: z.number().int().positive(),
  fee: z.number().int().nonnegative(),
  status: z.enum(["OPEN", "CANCELLED"]),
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

export const adminDashboardSchema = z.object({
  users: z.object({ total: z.number().int().nonnegative(), admins: z.number().int().nonnegative(), premium: z.number().int().nonnegative() }),
  courtSessions: z.object({ open: z.number().int().nonnegative(), upcoming: z.number().int().nonnegative() }),
  reservations: z.object({ confirmed: z.number().int().nonnegative(), waitlisted: z.number().int().nonnegative() }),
  activePenalties: z.number().int().nonnegative(),
  pendingOutboxJobs: z.number().int().nonnegative(),
});

export const adminUserSchema = z.object({
  id: z.string(),
  role: z.enum(["MEMBER", "ADMIN"]),
  membershipTier: z.enum(["NORMAL", "PREMIUM"]),
  displayName: z.string().nullable(),
  portalIdentifier: z.string().nullable(),
  chineseName: z.string().nullable(),
  studentId: z.string().nullable(),
  email: z.string().email().nullable(),
});

export const adminUsersSchema = z.array(adminUserSchema);

export const notificationPublishResultSchema = z.object({
  id: z.string(),
  recipientCount: z.number().int().nonnegative(),
});

export type CourtSession = z.infer<typeof courtSessionSchema>;
export type Reservation = z.infer<typeof reservationSchema>;
export type WalletResponse = z.infer<typeof walletResponseSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type Competition = z.infer<typeof competitionSchema>;
export type CheckInResponse = z.infer<typeof checkInResponseSchema>;
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
export type AdminUser = z.infer<typeof adminUserSchema>;
export type NotificationPublishResult = z.infer<typeof notificationPublishResultSchema>;
