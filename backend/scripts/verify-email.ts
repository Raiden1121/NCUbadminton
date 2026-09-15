import { loadConfig } from "@ncu-mis-badminton/config";
import { loadRootEnv } from "../src/lib/load-env.js";
import { createGmailSmtpTransport } from "../src/modules/notifications/infrastructure/gmail-smtp-sender.js";

loadRootEnv();

const config = loadConfig();
if (
  !config.GMAIL_SMTP_USER ||
  !config.GMAIL_SMTP_APP_PASSWORD ||
  !config.EMAIL_FROM
) {
  throw new Error(
    "GMAIL_SMTP_USER, GMAIL_SMTP_APP_PASSWORD and EMAIL_FROM are required for Gmail SMTP verification.",
  );
}

const transport = createGmailSmtpTransport({
  user: config.GMAIL_SMTP_USER,
  appPassword: config.GMAIL_SMTP_APP_PASSWORD,
  from: config.EMAIL_FROM,
  ...(config.GMAIL_SMTP_HOST ? { host: config.GMAIL_SMTP_HOST } : {}),
  ...(config.GMAIL_SMTP_PORT ? { port: config.GMAIL_SMTP_PORT } : {}),
});

try {
  await transport.verify();
  console.log("Gmail SMTP connection verified.");
} finally {
  transport.close();
}
