import type { FastifyInstance } from "fastify";
import type { AppConfig } from "@ncu-mis-badminton/config";
import type { AuthApplication } from "../modules/auth/application/auth-application.js";
import type { MembershipApplication } from "../modules/membership/application/membership-service.js";
import type { ReservationApplication } from "../modules/reservations/application/reservation-service.js";
import type { CheckInApplication } from "../modules/check-in/application/check-in-service.js";
import type { WalletApplication } from "../modules/wallet/application/wallet-service.js";
import type { NotificationApplication } from "../modules/notifications/application/notification-service.js";
import type { CompetitionApplication } from "../modules/competition/application/competition-service.js";
import type { AdminApplication } from "../modules/admin/application/admin-service.js";
import type { StorageApplication } from "../modules/storage/application/storage-service.js";
import type { AccountingApplication } from "../modules/accounting/application/accounting-service.js";

export interface AppDependencies {
  config: AppConfig;
  auth: AuthApplication;
  membership?: MembershipApplication;
  reservations?: ReservationApplication;
  checkIn?: CheckInApplication;
  wallet?: WalletApplication;
  notifications?: NotificationApplication;
  competitions?: CompetitionApplication;
  admin?: AdminApplication;
  cleanupJob?: () => Promise<{
    sessionsScanned: number;
    sessionsChanged: number;
    competitionsScanned: number;
    competitionsChanged: number;
  }>;
  noShowJob?: () => Promise<{ scanned: number; changed: number; penaltiesCreated: number }>;
  emailJob?: () => Promise<{ scanned: number; sent: number; failed: number }>;
  storage?: StorageApplication;
  accounting?: AccountingApplication;
}

export type RouteContext = AppDependencies & { app: FastifyInstance };
