import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/index.js";

const localSecrets = {
  SESSION_TOKEN_PEPPER: "session-pepper-for-tests-1234567890",
  QR_TOKEN_PEPPER: "qr-pepper-for-tests-1234567890",
  PREMIUM_CODE_PEPPER: "premium-pepper-for-tests-1234567890",
  INTERNAL_JOB_TOKEN: "internal-job-token-for-tests-1234567890",
};

describe("runtime configuration", () => {
  it("loads local configuration when all cryptographic secrets are explicit", () => {
    const config = loadConfig({ NODE_ENV: "development", ...localSecrets });
    expect(config.SESSION_COOKIE_NAME).toBe("ncu_mis_session");
    expect(config.SERVICE_MODE).toBe("api");
  });

  it("rejects local configuration when cryptographic secrets are missing", () => {
    expect(() => loadConfig({ NODE_ENV: "development" })).toThrow(/SESSION_TOKEN_PEPPER|QR_TOKEN_PEPPER|PREMIUM_CODE_PEPPER/i);
  });

  it("treats blank optional integrations as disabled in development", () => {
    const config = loadConfig({
      NODE_ENV: "development",
      ...localSecrets,
      PORTAL_CLIENT_ID: "",
      PORTAL_CLIENT_SECRET: "",
      GMAIL_SMTP_USER: "",
      GMAIL_SMTP_APP_PASSWORD: "",
      EMAIL_FROM: "",
      INTERNAL_JOB_TOKEN: "",
    });

    expect(config.PORTAL_CLIENT_ID).toBeUndefined();
    expect(config.GMAIL_SMTP_USER).toBeUndefined();
    expect(config.GMAIL_SMTP_APP_PASSWORD).toBeUndefined();
    expect(config.EMAIL_FROM).toBeUndefined();
    expect(config.INTERNAL_JOB_TOKEN).toBeUndefined();
  });

  it("loads Gmail SMTP credentials without exposing them as a client setting", () => {
    const config = loadConfig({
      NODE_ENV: "development",
      ...localSecrets,
      GMAIL_SMTP_USER: "badminton.club@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "abcdefghijklmnop",
      EMAIL_FROM: "badminton.club@gmail.com",
    });

    expect(config.GMAIL_SMTP_USER).toBe("badminton.club@gmail.com");
    expect(config.GMAIL_SMTP_APP_PASSWORD).toBe("abcdefghijklmnop");
    expect(config.EMAIL_FROM).toBe("badminton.club@gmail.com");
  });

  it("loads production configuration without object storage settings", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      FRONTEND_URL: "https://ncumisbadminton.raiden121.work",
      PORTAL_REDIRECT_URI: "https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback",
      DATABASE_URL: "postgresql://badminton:password@postgres:5432/badminton?schema=public",
      ...localSecrets,
      PORTAL_CLIENT_ID: "client-id",
      PORTAL_CLIENT_SECRET: "client-secret",
      GMAIL_SMTP_USER: "badminton.club@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "abcdefghijklmnop",
      EMAIL_FROM: "badminton.club@gmail.com",
    });

    expect(config.NODE_ENV).toBe("production");
    expect(config.FRONTEND_URL).toBe("https://ncumisbadminton.raiden121.work");
    expect(Object.hasOwn(config, "GCS_BUCKET_NAME")).toBe(false);
  });

  it("does not allow production to fall back to local secrets or URLs", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/required|production configuration is incomplete/i);
  });
});
