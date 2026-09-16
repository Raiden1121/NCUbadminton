import type { AddressInfo } from "node:net";
import { loadConfig } from "@ncu-mis-badminton/config";
import { buildApp } from "./app.js";
import { createPrismaClient } from "./lib/prisma.js";
import { loadRootEnv } from "./lib/load-env.js";
import { createAuthApplication } from "./modules/auth/application/auth-service.js";
import { PortalOAuthClient } from "./modules/auth/infrastructure/portal-oauth-client.js";
import { PrismaAuthStore } from "./modules/auth/infrastructure/prisma-auth-store.js";
import { createMembershipApplication } from "./modules/membership/application/membership-service.js";
import { PrismaMembershipStore } from "./modules/membership/infrastructure/prisma-membership-store.js";
import { createReservationApplication } from "./modules/reservations/application/reservation-service.js";
import { PrismaReservationStore } from "./modules/reservations/infrastructure/prisma-reservation-store.js";
import { createCheckInApplication } from "./modules/check-in/application/check-in-service.js";
import { PrismaCheckInStore } from "./modules/check-in/infrastructure/prisma-check-in-store.js";
import { createWalletApplication } from "./modules/wallet/application/wallet-service.js";
import { PrismaWalletStore } from "./modules/wallet/infrastructure/prisma-wallet-store.js";
import { createAccountingApplication } from "./modules/accounting/application/accounting-service.js";
import { PrismaAccountingStore } from "./modules/accounting/infrastructure/prisma-accounting-store.js";
import { createNotificationApplication } from "./modules/notifications/application/notification-service.js";
import { PrismaNotificationStore } from "./modules/notifications/infrastructure/prisma-notification-store.js";
import { PrismaCompetitionStore } from "./modules/competition/infrastructure/prisma-competition-store.js";
import { createCompetitionApplication } from "./modules/competition/application/competition-service.js";
import { createAdminApplication } from "./modules/admin/application/admin-service.js";
import { PrismaAdminStore } from "./modules/admin/infrastructure/prisma-admin-store.js";
import { PrismaViolationStore } from "./modules/violations/infrastructure/prisma-violation-store.js";
import { runNoShowJob } from "./modules/violations/application/no-show-job.js";
import { createStorageApplication } from "./modules/storage/application/storage-service.js";
import { GcsSignedUploadPort } from "./modules/storage/infrastructure/gcs-signed-upload-port.js";
import { runEmailDeliveryBatch } from "./modules/notifications/application/email-worker.js";
import { PrismaEmailDeliveryStore } from "./modules/notifications/infrastructure/prisma-email-delivery-store.js";
import { createGmailSmtpSender } from "./modules/notifications/infrastructure/gmail-smtp-sender.js";
import { runCleanupJob } from "./modules/admin/application/cleanup-job.js";

loadRootEnv();

const config = loadConfig();
const prisma = createPrismaClient();
const store = new PrismaAuthStore(prisma);
const portal = new PortalOAuthClient(config);
const auth = createAuthApplication({ config, store, portal });
const membershipStore = new PrismaMembershipStore(prisma, config.PREMIUM_CODE_PEPPER);
const membership = createMembershipApplication({ store: membershipStore, pepper: config.PREMIUM_CODE_PEPPER });
const violationStore = new PrismaViolationStore(prisma);
const reservationStore = new PrismaReservationStore(prisma, config.QR_TOKEN_PEPPER, violationStore);
const reservations = createReservationApplication({ store: reservationStore });
const checkInStore = new PrismaCheckInStore(prisma);
const checkIn = createCheckInApplication({ store: checkInStore, pepper: config.QR_TOKEN_PEPPER });
const walletStore = new PrismaWalletStore(prisma);
const wallet = createWalletApplication({ store: walletStore });
const accountingStore = new PrismaAccountingStore(prisma);
const accounting = createAccountingApplication({
  store: accountingStore,
  tokenTopUp: async (input) => {
    await wallet.topUp({
      userId: input.userId,
      operatorAdminId: input.operatorAdminId,
      amount: input.amount,
      idempotencyKey: input.idempotencyKey,
      ...(input.description ? { reason: input.description } : {}),
    });
    const entry = await accountingStore.getByIdempotencyKey(input.idempotencyKey);
    if (!entry) throw new Error("Token top-up was completed without a cash ledger entry");
    return entry;
  },
});
const notificationStore = new PrismaNotificationStore(prisma);
const notifications = createNotificationApplication({ store: notificationStore });
const competitionStore = new PrismaCompetitionStore(prisma);
const competitions = createCompetitionApplication({ store: competitionStore });
const adminStore = new PrismaAdminStore(prisma);
const admin = createAdminApplication({ store: adminStore });
const storage = config.GCS_BUCKET_NAME
  ? createStorageApplication({ signer: new GcsSignedUploadPort(config.GCS_BUCKET_NAME) })
  : undefined;
const emailConfig = config.GMAIL_SMTP_USER && config.GMAIL_SMTP_APP_PASSWORD && config.EMAIL_FROM
  ? {
      user: config.GMAIL_SMTP_USER,
      appPassword: config.GMAIL_SMTP_APP_PASSWORD,
      from: config.EMAIL_FROM,
      ...(config.GMAIL_SMTP_HOST ? { host: config.GMAIL_SMTP_HOST } : {}),
      ...(config.GMAIL_SMTP_PORT ? { port: config.GMAIL_SMTP_PORT } : {}),
    }
  : undefined;
const emailJob = emailConfig
  ? () => runEmailDeliveryBatch({
      store: new PrismaEmailDeliveryStore(prisma, config.PREMIUM_CODE_PEPPER),
      send: createGmailSmtpSender(emailConfig),
    })
  : undefined;
const app = await buildApp({
  config,
  auth,
  membership,
  reservations,
  checkIn,
  wallet,
  notifications,
  competitions,
  admin,
  cleanupJob: () => runCleanupJob({ reservations: reservationStore, competitions: competitionStore }),
  noShowJob: () => runNoShowJob({ store: violationStore }),
  ...(emailJob ? { emailJob } : {}),
  ...(storage ? { storage } : {}),
  accounting,
});

try {
  await prisma.$connect();
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
  const address = app.server.address() as AddressInfo;
  app.log.info(`API listening on ${address.address}:${address.port}`);
} catch (error) {
  app.log.error(error);
  await app.close();
  await prisma.$disconnect();
  process.exitCode = 1;
}

const shutdown = async (signal: string): Promise<void> => {
  app.log.info(`Received ${signal}, shutting down`);
  await app.close();
  await prisma.$disconnect();
};

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
