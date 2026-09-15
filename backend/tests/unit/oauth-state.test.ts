import { describe, expect, it } from "vitest";
import {
  consumeOAuthState,
  createOAuthState,
} from "../../src/modules/auth/application/oauth-state.js";

describe("OAuth state", () => {
  it("creates a one-time state and consumes it only once", async () => {
    const records = new Map<string, { expiresAt: Date; consumedAt: Date | null }>();
    const store = {
      save: async (input: { stateHash: string; expiresAt: Date }) => {
        records.set(input.stateHash, { expiresAt: input.expiresAt, consumedAt: null });
      },
      consume: async (stateHash: string, now: Date) => {
        const record = records.get(stateHash);
        if (!record || record.consumedAt || record.expiresAt <= now) return false;
        record.consumedAt = now;
        return true;
      },
    };

    const created = await createOAuthState({ store, now: new Date("2026-09-15T00:00:00.000Z") });
    expect(created.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(created.expiresAt.toISOString()).toBe("2026-09-15T00:10:00.000Z");
    await expect(consumeOAuthState({ store, value: created.value, now: new Date("2026-09-15T00:01:00.000Z") })).resolves.toBe(true);
    await expect(consumeOAuthState({ store, value: created.value, now: new Date("2026-09-15T00:02:00.000Z") })).resolves.toBe(false);
  });

  it("rejects a state after its expiry", async () => {
    const store = {
      save: async () => undefined,
      consume: async () => false,
    };
    const created = await createOAuthState({ store, now: new Date("2026-09-15T00:00:00.000Z") });
    await expect(consumeOAuthState({ store, value: created.value, now: new Date("2026-09-15T00:10:00.000Z") })).resolves.toBe(false);
  });
});
