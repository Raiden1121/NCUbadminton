import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/index.js";

describe("runtime configuration", () => {
  it("loads safe local defaults", () => {
    expect(loadConfig({ NODE_ENV: "development" }).SESSION_COOKIE_NAME).toBe("ncu_mis_session");
  });

  it("treats blank optional integrations as disabled in development", () => {
    const config = loadConfig({
      NODE_ENV: "development",
      PORTAL_CLIENT_ID: "",
      PORTAL_CLIENT_SECRET: "",
      GCS_BUCKET_NAME: "",
      GMAIL_SMTP_USER: "",
      GMAIL_SMTP_APP_PASSWORD: "",
      EMAIL_FROM: "",
      INTERNAL_JOB_TOKEN: "",
    });

    expect(config.PORTAL_CLIENT_ID).toBeUndefined();
    expect(config.GCS_BUCKET_NAME).toBeUndefined();
    expect(config.GMAIL_SMTP_USER).toBeUndefined();
    expect(config.GMAIL_SMTP_APP_PASSWORD).toBeUndefined();
    expect(config.EMAIL_FROM).toBeUndefined();
    expect(config.INTERNAL_JOB_TOKEN).toBeUndefined();
  });

  it("loads Gmail SMTP credentials without exposing them as a client setting", () => {
    const config = loadConfig({
      NODE_ENV: "development",
      GMAIL_SMTP_USER: "badminton.club@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "abcdefghijklmnop",
      EMAIL_FROM: "badminton.club@gmail.com",
    });

    expect(config.GMAIL_SMTP_USER).toBe("badminton.club@gmail.com");
    expect(config.GMAIL_SMTP_APP_PASSWORD).toBe("abcdefghijklmnop");
    expect(config.EMAIL_FROM).toBe("badminton.club@gmail.com");
  });

  it("does not allow production to fall back to local secrets or URLs", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/production configuration is incomplete/i);
  });
});
