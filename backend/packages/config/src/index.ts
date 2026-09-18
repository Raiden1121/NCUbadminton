import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]);
const blankToUndefined = (value: unknown) => typeof value === "string" && value.trim() === "" ? undefined : value;
const optionalString = z.preprocess(blankToUndefined, z.string().optional());
const optionalEmail = z.preprocess(blankToUndefined, z.string().email().optional());
const optionalSecret = z.preprocess(blankToUndefined, z.string().min(16).optional());
const requiredSecret = z.preprocess(blankToUndefined, z.string().min(16));
const optionalPort = z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(65535).optional());

const envSchema = z.object({
  NODE_ENV: nodeEnvSchema.default("development"),
  SERVICE_MODE: z.enum(["api", "jobs"]).default("api"),
  PORT: z.coerce.number().int().positive().default(3000),
  FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1).default("postgresql://badminton:badminton@localhost:5434/badminton?schema=public"),
  SESSION_TOKEN_PEPPER: requiredSecret,
  QR_TOKEN_PEPPER: requiredSecret,
  PREMIUM_CODE_PEPPER: requiredSecret,
  SESSION_COOKIE_NAME: z.string().min(1).default("ncu_mis_session"),
  CSRF_COOKIE_NAME: z.string().min(1).default("ncu_mis_csrf"),
  PORTAL_CLIENT_ID: optionalString,
  PORTAL_CLIENT_SECRET: optionalString,
  PORTAL_AUTH_URL: z.string().url().default("https://portal.ncu.edu.tw/oauth2/authorization"),
  PORTAL_TOKEN_URL: z.string().url().default("https://portal.ncu.edu.tw/oauth2/token"),
  PORTAL_USERINFO_URL: z.string().url().default("https://portal.ncu.edu.tw/apis/oauth/v1/info"),
  PORTAL_REDIRECT_URI: z.string().url().default("http://localhost:3000/api/v1/auth/portal/callback"),
  PORTAL_SCOPES: z.string().default("identifier chinese-name student-id academy-records faculty-records email"),
  BOOTSTRAP_ADMIN_IDENTIFIER: optionalString,
  GMAIL_SMTP_USER: optionalEmail,
  GMAIL_SMTP_APP_PASSWORD: optionalString,
  GMAIL_SMTP_HOST: optionalString,
  GMAIL_SMTP_PORT: optionalPort,
  EMAIL_FROM: optionalEmail,
  INTERNAL_JOB_TOKEN: optionalSecret,
  TRUST_PROXY_HOPS: z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(10).optional()),
  GCS_BUCKET_NAME: z.preprocess(blankToUndefined, z.string().min(1).optional()),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const config = envSchema.parse(env);
  if (config.NODE_ENV === "production") {
    const required = [
      "DATABASE_URL",
      "SESSION_TOKEN_PEPPER",
      "QR_TOKEN_PEPPER",
      "PREMIUM_CODE_PEPPER",
      "PORTAL_CLIENT_ID",
      "PORTAL_CLIENT_SECRET",
      "INTERNAL_JOB_TOKEN",
      "GCS_BUCKET_NAME",
      "GMAIL_SMTP_USER",
      "GMAIL_SMTP_APP_PASSWORD",
      "EMAIL_FROM",
    ] as const;
    const missing: string[] = required.filter((key) => !env[key]?.trim());
    if (!config.FRONTEND_URL.startsWith("https://")) missing.push("FRONTEND_URL");
    if (!config.PORTAL_REDIRECT_URI.startsWith("https://")) missing.push("PORTAL_REDIRECT_URI");
    if (missing.length > 0) throw new Error(`Production configuration is incomplete: ${missing.join(", ")}`);
  }
  return config;
}
