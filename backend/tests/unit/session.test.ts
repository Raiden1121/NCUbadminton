import { describe, expect, it } from "vitest";
import {
  createOpaqueToken,
  hashOpaqueToken,
  getCsrfCookieOptions,
  getSessionCookieOptions,
} from "../../src/modules/auth/domain/session.js";

describe("session security primitives", () => {
  it("creates a high-entropy token that is only represented by its hash at rest", () => {
    const token = createOpaqueToken();
    const hash = hashOpaqueToken(token, "test-pepper");

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashOpaqueToken(token, "test-pepper")).toBe(hash);
    expect(hashOpaqueToken(token, "wrong-pepper")).not.toBe(hash);
  });

  it("uses a browser session cookie locally and a secure cookie in production", () => {
    expect(getSessionCookieOptions("development")).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
    });
    expect(getSessionCookieOptions("production")).toMatchObject({
      httpOnly: true,
      sameSite: "none",
      secure: true,
      path: "/",
    });
    expect(getCsrfCookieOptions("production")).toMatchObject({
      httpOnly: false,
      sameSite: "none",
      secure: true,
      path: "/",
    });
  });
});
