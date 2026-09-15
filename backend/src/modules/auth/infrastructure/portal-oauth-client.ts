import JSONbig from "json-bigint";
import type { AppConfig } from "@ncu-mis-badminton/config";
import { AppError } from "../../../lib/errors.js";
import type { PortalIdentityPayload } from "../domain/portal-identity.js";

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

interface TokenResponse {
  access_token: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError({ statusCode: 502, code: "PORTAL_INVALID_RESPONSE", message: "Portal 回傳資料格式不正確。" });
  }
  return value as Record<string, unknown>;
}

function parseJson(text: string): unknown {
  try {
    return JSONbig({ useNativeBigInt: true }).parse(text);
  } catch {
    throw new AppError({ statusCode: 502, code: "PORTAL_INVALID_RESPONSE", message: "Portal 回傳資料格式不正確。" });
  }
}

function requireConfig(value: string | undefined, code: string, message: string): string {
  if (!value) throw new AppError({ statusCode: 500, code, message });
  return value;
}

export class PortalOAuthClient {
  constructor(
    private readonly config: AppConfig,
    private readonly fetcher: FetchLike = fetch,
  ) {}

  buildAuthorizationUrl(input: { state: string }): string {
    const clientId = requireConfig(this.config.PORTAL_CLIENT_ID, "PORTAL_CONFIG_MISSING", "Portal Client ID 尚未設定。");
    const url = new URL(this.config.PORTAL_AUTH_URL);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", this.config.PORTAL_REDIRECT_URI);
    url.searchParams.set("scope", this.config.PORTAL_SCOPES);
    url.searchParams.set("state", input.state);
    return url.toString();
  }

  async fetchIdentity(code: string): Promise<PortalIdentityPayload> {
    const clientId = requireConfig(this.config.PORTAL_CLIENT_ID, "PORTAL_CONFIG_MISSING", "Portal Client ID 尚未設定。");
    const clientSecret = requireConfig(this.config.PORTAL_CLIENT_SECRET, "PORTAL_CONFIG_MISSING", "Portal Client Secret 尚未設定。");
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: this.config.PORTAL_REDIRECT_URI,
    });

    let tokenResponse: Response;
    try {
      tokenResponse = await this.fetcher(this.config.PORTAL_TOKEN_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError({ statusCode: 502, code: "PORTAL_UNAVAILABLE", message: "目前無法連線中央大學 Portal。" });
    }

    if (!tokenResponse.ok) {
      await tokenResponse.text();
      throw new AppError({ statusCode: 502, code: "PORTAL_TOKEN_EXCHANGE_FAILED", message: "Portal 登入交換失敗。" });
    }

    const tokenData = asRecord(parseJson(await tokenResponse.text()));
    const accessToken = tokenData.access_token;
    if (typeof accessToken !== "string" || accessToken.length === 0) {
      throw new AppError({ statusCode: 502, code: "PORTAL_TOKEN_EXCHANGE_FAILED", message: "Portal 未回傳有效 access token。" });
    }

    let identityResponse: Response;
    try {
      identityResponse = await this.fetcher(this.config.PORTAL_USERINFO_URL, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError({ statusCode: 502, code: "PORTAL_UNAVAILABLE", message: "目前無法取得 Portal 使用者資料。" });
    }

    if (!identityResponse.ok) {
      await identityResponse.text();
      throw new AppError({ statusCode: 502, code: "PORTAL_IDENTITY_FAILED", message: "無法取得 Portal 使用者資料。" });
    }

    const identity = asRecord(parseJson(await identityResponse.text()));
    if (typeof identity.id !== "bigint" && typeof identity.id !== "string" && typeof identity.id !== "number") {
      throw new AppError({ statusCode: 502, code: "PORTAL_IDENTITY_FAILED", message: "Portal 使用者資料缺少有效識別碼。" });
    }
    return identity as unknown as PortalIdentityPayload;
  }
}

