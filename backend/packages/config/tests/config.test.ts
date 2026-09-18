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
      ...localSecrets,
      GMAIL_SMTP_USER: "badminton.club@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "abcdefghijklmnop",
      EMAIL_FROM: "badminton.club@gmail.com",
    });

    expect(config.GMAIL_SMTP_USER).toBe("badminton.club@gmail.com");
    expect(config.GMAIL_SMTP_APP_PASSWORD).toBe("abcdefghijklmnop");
    expect(config.EMAIL_FROM).toBe("badminton.club@gmail.com");
  });

  it("does not allow production to fall back to local secrets or URLs", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/required|production configuration is incomplete/i);
  });
});
