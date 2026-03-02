import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGoogleAuthorizationRequest,
  readGoogleOauthCookie,
  resetGoogleOauthCache,
} from "@/lib/oauth/google";

const ORIGINAL_ENV = { ...process.env };
const originalFetch = global.fetch;

describe("google oauth helpers", () => {
  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      APP_ORIGIN: "http://localhost:3000",
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      SESSION_SECRET: "test-secret",
    };
    resetGoogleOauthCache();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    global.fetch = originalFetch;
    vi.restoreAllMocks();
    resetGoogleOauthCache();
  });

  it("builds a google authorization url and signed oauth cookie", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
        token_endpoint: "https://oauth2.googleapis.com/token",
        issuer: "https://accounts.google.com",
        jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
      }),
    }) as typeof fetch;

    const request = new Request("http://localhost:3000/api/auth/google/start");
    const result = await createGoogleAuthorizationRequest(request);

    const url = new URL(result.authorizationUrl);
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("client_id")).toBe("google-client-id");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/google/callback");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");

    const cookie = readGoogleOauthCookie(result.cookieValue);
    expect(cookie?.state).toBe(url.searchParams.get("state"));
    expect(cookie?.verifier).toBeTruthy();
  });
});
