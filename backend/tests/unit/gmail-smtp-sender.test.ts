import { describe, expect, it } from "vitest";
import {
  createGmailSmtpSender,
  getGmailSmtpTransportOptions,
  type GmailSmtpMail,
  type GmailSmtpTransport,
} from "../../src/modules/notifications/infrastructure/gmail-smtp-sender.js";

describe("Gmail SMTP sender", () => {
  it("uses Gmail SSL SMTP defaults with the complete account and app password", () => {
    expect(
      getGmailSmtpTransportOptions({
        user: "badminton.club@gmail.com",
        appPassword: "abcd efgh ijkl mnop",
        from: "badminton.club@gmail.com",
      }),
    ).toEqual({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: "badminton.club@gmail.com",
        pass: "abcdefghijklmnop",
      },
    });
  });

  it("maps an important notification to a Gmail SMTP message", async () => {
    const messages: GmailSmtpMail[] = [];
    const transport: GmailSmtpTransport = {
      sendMail: async (message) => {
        messages.push(message);
      },
    };

    const sent = await createGmailSmtpSender(
      {
        user: "badminton.club@gmail.com",
        appPassword: "app-password-for-test",
        from: "badminton.club@gmail.com",
      },
      transport,
    )({
      id: "delivery-1",
      email: "member@example.com",
      subject: "場次異動",
      body: "你的預約場次已更新。",
    });

    expect(sent).toBe(true);
    expect(messages).toEqual([
      {
        from: "badminton.club@gmail.com",
        to: "member@example.com",
        subject: "場次異動",
        text: "你的預約場次已更新。",
      },
    ]);
  });
});
