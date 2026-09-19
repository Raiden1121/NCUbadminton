import { createHmac, randomBytes } from "node:crypto";

export type SessionCookieSameSite = "lax" | "strict" | "none";

export interface SessionCookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: SessionCookieSameSite;
  path: string;
  maxAge?: number;
}

export function createOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string, pepper: string): string {
  return createHmac("sha256", pepper).update(token).digest("hex");
}

export function getSessionCookieOptions(nodeEnv: string): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: nodeEnv === "production",
    sameSite: nodeEnv === "production" ? "none" : "lax",
    path: "/",
    maxAge: 24 * 60 * 60,
  };
}

export function getCsrfCookieOptions(nodeEnv: string): SessionCookieOptions {
  return {
    httpOnly: false,
    secure: nodeEnv === "production",
    sameSite: nodeEnv === "production" ? "none" : "lax",
    path: "/",
    maxAge: 24 * 60 * 60,
  };
}
