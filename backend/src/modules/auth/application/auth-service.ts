import { timingSafeEqual } from "node:crypto";
import type { AppConfig } from "@ncu-mis-badminton/config";
import { SESSION_TTL_HOURS } from "@ncu-mis-badminton/shared";
import { AppError } from "../../../lib/errors.js";
import {
  createOpaqueToken,
  hashOpaqueToken,
} from "../domain/session.js";
import {
  normalizePortalIdentity,
  type NormalizedPortalIdentity,
  type PortalIdentityPayload,
} from "../domain/portal-identity.js";
import {
  consumeOAuthState,
  createOAuthState,
  type OAuthStateStore,
} from "./oauth-state.js";
import {
  provisionPortalUser,
  type ProvisionedAccount,
  type UserProvisioningStore,
} from "./provision-user.js";
import type {
  AuthApplication,
  BeginPortalLoginResult,
  CompletePortalLoginResult,
} from "./auth-application.js";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";

export interface AuthStore extends OAuthStateStore, UserProvisioningStore {
  createSession(input: {
    userId: string;
    tokenHash: string;
    csrfTokenHash: string;
    expiresAt: Date;
    userAgent?: string;
  }): Promise<void>;
  findSession(tokenHash: string, now: Date): Promise<{ userId: string } | null>;
  revokeSession(tokenHash: string, now: Date): Promise<void>;
  verifySessionCsrf?(input: { tokenHash: string; csrfTokenHash: string; now: Date }): Promise<boolean>;
  getMe(userId: string): Promise<MeResponse | null>;
}

export interface PortalOAuthPort {
  buildAuthorizationUrl(input: { state: string }): string;
  fetchIdentity(code: string): Promise<PortalIdentityPayload | NormalizedPortalIdentity>;
}

function sameSecret(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function asNormalizedIdentity(value: PortalIdentityPayload | NormalizedPortalIdentity): NormalizedPortalIdentity {
  if ("portalId" in value) return value;
  return normalizePortalIdentity(value);
}

export function createAuthApplication(input: {
  config: AppConfig;
  store: AuthStore;
  portal: PortalOAuthPort;
  now?: () => Date;
}): AuthApplication {
  const now = input.now ?? (() => new Date());
  const stateStore: OAuthStateStore = {
    save: async (state) => input.store.save(state),
    consume: async (stateHash, at) => input.store.consume(stateHash, at),
  };

  return {
    async beginPortalLogin(options): Promise<BeginPortalLoginResult> {
      const created = await createOAuthState({
        store: stateStore,
        now: now(),
        pepper: input.config.SESSION_TOKEN_PEPPER,
        redirectUri: input.config.PORTAL_REDIRECT_URI,
        ...(options?.returnPath ? { returnPath: options.returnPath } : {}),
      });
      return {
        authorizationUrl: input.portal.buildAuthorizationUrl({ state: created.value }),
        stateCookie: created.value,
      };
    },

    async completePortalLogin(callback): Promise<CompletePortalLoginResult> {
      if (!callback.stateCookie || !sameSecret(callback.state, callback.stateCookie)) {
        throw new AppError({
          statusCode: 401,
          code: "AUTH_STATE_INVALID",
          message: "登入狀態已失效，請重新登入。",
        });
      }

      const at = now();
      const validState = await consumeOAuthState({
        store: stateStore,
        value: callback.state,
        now: at,
        pepper: input.config.SESSION_TOKEN_PEPPER,
      });
      if (!validState) {
        throw new AppError({
          statusCode: 401,
          code: "AUTH_STATE_INVALID",
          message: "登入狀態已失效，請重新登入。",
        });
      }

      const identity = asNormalizedIdentity(await input.portal.fetchIdentity(callback.code));
      const account = await provisionPortalUser({ identity, store: input.store });
      const sessionToken = createOpaqueToken();
      const csrfToken = createOpaqueToken();
      const expiresAt = new Date(at.getTime() + SESSION_TTL_HOURS * 60 * 60 * 1000);
      await input.store.createSession({
        userId: account.id,
        tokenHash: hashOpaqueToken(sessionToken, input.config.SESSION_TOKEN_PEPPER),
        csrfTokenHash: hashOpaqueToken(csrfToken, input.config.SESSION_TOKEN_PEPPER),
        expiresAt,
        ...(callback.userAgent ? { userAgent: callback.userAgent } : {}),
      });

      return {
        sessionToken,
        csrfToken,
        redirectTo: `${input.config.FRONTEND_URL.replace(/\/$/, "")}/`,
      };
    },

    async getCurrentUser({ sessionToken }): Promise<MeResponse | null> {
      const session = await input.store.findSession(
        hashOpaqueToken(sessionToken, input.config.SESSION_TOKEN_PEPPER),
        now(),
      );
      return session ? input.store.getMe(session.userId) : null;
    },

    async revokeSession({ sessionToken }): Promise<void> {
      await input.store.revokeSession(
        hashOpaqueToken(sessionToken, input.config.SESSION_TOKEN_PEPPER),
        now(),
      );
    },

    async verifyCsrf({ sessionToken, csrfToken }): Promise<boolean> {
      if (!input.store.verifySessionCsrf) return true;
      return input.store.verifySessionCsrf({
        tokenHash: hashOpaqueToken(sessionToken, input.config.SESSION_TOKEN_PEPPER),
        csrfTokenHash: hashOpaqueToken(csrfToken, input.config.SESSION_TOKEN_PEPPER),
        now: now(),
      });
    },
  };
}
