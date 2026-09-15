import type { MeResponse } from "@ncu-mis-badminton/api-contract";

export interface BeginPortalLoginResult {
  authorizationUrl: string;
  stateCookie: string;
}

export interface CompletePortalLoginInput {
  code: string;
  state: string;
  stateCookie: string | undefined;
  userAgent?: string;
}

export interface CompletePortalLoginResult {
  sessionToken: string;
  csrfToken: string;
  redirectTo: string;
}

export interface AuthApplication {
  beginPortalLogin(input?: { returnPath?: string }): Promise<BeginPortalLoginResult>;
  completePortalLogin(input: CompletePortalLoginInput): Promise<CompletePortalLoginResult>;
  getCurrentUser(input: { sessionToken: string }): Promise<MeResponse | null>;
  revokeSession(input: { sessionToken: string }): Promise<void>;
  verifyCsrf?(input: { sessionToken: string; csrfToken: string }): Promise<boolean>;
}
