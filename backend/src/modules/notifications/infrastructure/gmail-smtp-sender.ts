import nodemailer, { type Transporter } from "nodemailer";
import type { EmailDelivery } from "../application/email-worker.js";

export interface GmailSmtpSenderConfig {
  user: string;
  appPassword: string;
  from: string;
  host?: string;
  port?: number;
}

export interface GmailSmtpMail {
  from: string;
  to: string;
  subject: string;
  text: string;
}

export interface GmailSmtpTransport {
  sendMail(message: GmailSmtpMail): Promise<unknown>;
}

export interface GmailSmtpTransportOptions {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
}

export function getGmailSmtpTransportOptions(
  config: GmailSmtpSenderConfig,
): GmailSmtpTransportOptions {
  const port = config.port ?? 465;
  return {
    host: config.host ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: {
      user: config.user,
      pass: config.appPassword.replace(/\s/g, ""),
    },
  };
}

export function createGmailSmtpTransport(
  config: GmailSmtpSenderConfig,
): Transporter {
  return nodemailer.createTransport(getGmailSmtpTransportOptions(config));
}

export function createGmailSmtpSender(
  config: GmailSmtpSenderConfig,
  transport: GmailSmtpTransport = createGmailSmtpTransport(config),
) {
  return async (delivery: EmailDelivery): Promise<boolean> => {
    await transport.sendMail({
      from: config.from,
      to: delivery.email,
      subject: delivery.subject,
      text: delivery.body,
    });
    return true;
  };
}
