import { createOpaqueToken, hashOpaqueToken } from "../domain/session.js";

export interface OAuthStateStore {
  save(input: { stateHash: string; expiresAt: Date; redirectUri?: string; returnPath?: string }): Promise<void>;
  consume(stateHash: string, now: Date): Promise<boolean>;
}

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export async function createOAuthState(input: {
  store: OAuthStateStore;
  now?: Date;
  pepper?: string;
  redirectUri?: string;
  returnPath?: string;
}): Promise<{ value: string; stateHash: string; expiresAt: Date }> {
  const now = input.now ?? new Date();
  const value = createOpaqueToken();
  const stateHash = hashOpaqueToken(value, input.pepper ?? "oauth-state-pepper");
  const expiresAt = new Date(now.getTime() + OAUTH_STATE_TTL_MS);
  await input.store.save({
    stateHash,
    expiresAt,
    ...(input.redirectUri ? { redirectUri: input.redirectUri } : {}),
    ...(input.returnPath ? { returnPath: input.returnPath } : {}),
  });
  return { value, stateHash, expiresAt };
}

export async function consumeOAuthState(input: {
  store: OAuthStateStore;
  value: string;
  now?: Date;
  pepper?: string;
}): Promise<boolean> {
  return input.store.consume(
    hashOpaqueToken(input.value, input.pepper ?? "oauth-state-pepper"),
    input.now ?? new Date(),
  );
}
