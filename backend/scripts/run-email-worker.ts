import { loadConfig } from "@ncu-mis-badminton/config";
import { loadRootEnv } from "../src/lib/load-env.js";
import { createPrismaClient } from "../src/lib/prisma.js";
import { runEmailDeliveryBatch } from "../src/modules/notifications/application/email-worker.js";
import { PrismaEmailDeliveryStore } from "../src/modules/notifications/infrastructure/prisma-email-delivery-store.js";
import { createGmailSmtpSender } from "../src/modules/notifications/infrastructure/gmail-smtp-sender.js";

loadRootEnv();

const config = loadConfig();
if (!config.GMAIL_SMTP_USER || !config.GMAIL_SMTP_APP_PASSWORD || !config.EMAIL_FROM) {
  throw new Error("GMAIL_SMTP_USER, GMAIL_SMTP_APP_PASSWORD and EMAIL_FROM are required for the email worker.");
}

const prisma = createPrismaClient();
try {
  const result = await runEmailDeliveryBatch({
    store: new PrismaEmailDeliveryStore(prisma, config.PREMIUM_CODE_PEPPER),
    send: createGmailSmtpSender({
      user: config.GMAIL_SMTP_USER,
      appPassword: config.GMAIL_SMTP_APP_PASSWORD,
      from: config.EMAIL_FROM,
      ...(config.GMAIL_SMTP_HOST ? { host: config.GMAIL_SMTP_HOST } : {}),
      ...(config.GMAIL_SMTP_PORT ? { port: config.GMAIL_SMTP_PORT } : {}),
    }),
  });
  console.log(JSON.stringify(result));
} finally {
  await prisma.$disconnect();
}
