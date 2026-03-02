import { createHash, createHmac, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { getPreferredAppOrigin } from "@/lib/requestSecurity";

const GOOGLE_DISCOVERY_URL = "https://accounts.google.com/.well-known/openid-configuration";
const GOOGLE_OAUTH_COOKIE = "oc_google_oauth";
const DISCOVERY_CACHE_TTL_MS = 60 * 60 * 1000;
const DEFAULT_SECRET = "replace-me-in-production-overload-coach";

type GoogleDiscoveryDocument = {
  authorization_endpoint: string;
  token_endpoint: string;
  issuer: string;
  jwks_uri: string;
};

type GoogleOauthStatePayload = {
  state: string;
  verifier: string;
  createdAt: number;
};

type GoogleIdTokenClaims = {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
};

let cachedDiscovery: { value: GoogleDiscoveryDocument; fetchedAt: number } | null = null;

function getSecret() {
  return process.env.SESSION_SECRET ?? DEFAULT_SECRET;
}

function base64UrlSha256(value: string) {
  return createHash("sha256").update(value).digest("base64url");
}

function signValue(value: string) {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

function encodeStateCookie(payload: GoogleOauthStatePayload) {
  const serialized = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${serialized}.${signValue(serialized)}`;
}

function decodeStateCookie(value: string | undefined) {
  if (!value) {
    return null;
  }

  const [serialized, signature] = value.split(".");
  if (!serialized || !signature) {
    return null;
  }

  if (signValue(serialized) !== signature) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(serialized, "base64url").toString("utf8")) as GoogleOauthStatePayload;
    if (!parsed.state || !parsed.verifier || !parsed.createdAt) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function getGoogleDiscoveryDocument() {
  const now = Date.now();
  if (cachedDiscovery && now - cachedDiscovery.fetchedAt < DISCOVERY_CACHE_TTL_MS) {
    return cachedDiscovery.value;
  }

  const response = await fetch(GOOGLE_DISCOVERY_URL, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Failed to load Google OpenID configuration.");
  }

  const discovery = (await response.json()) as GoogleDiscoveryDocument;
  cachedDiscovery = {
    value: discovery,
    fetchedAt: now,
  };
  return discovery;
}

function getGoogleClientId() {
  const value = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!value) {
    throw new Error("GOOGLE_CLIENT_ID is not configured.");
  }
  return value;
}

function getGoogleClientSecret() {
  const value = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!value) {
    throw new Error("GOOGLE_CLIENT_SECRET is not configured.");
  }
  return value;
}

export function isGoogleOauthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function resetGoogleOauthCache() {
  cachedDiscovery = null;
}

export function getGoogleOauthCookieName() {
  return GOOGLE_OAUTH_COOKIE;
}

export function getGoogleCallbackUrl(request: Request) {
  return new URL("/api/auth/google/callback", getPreferredAppOrigin(request)).toString();
}

export async function createGoogleAuthorizationRequest(request: Request) {
  const discovery = await getGoogleDiscoveryDocument();
  const clientId = getGoogleClientId();

  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(64).toString("base64url");
  const challenge = base64UrlSha256(verifier);
  const redirectUri = getGoogleCallbackUrl(request);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    include_granted_scopes: "true",
    prompt: "select_account",
  });

  return {
    authorizationUrl: `${discovery.authorization_endpoint}?${params.toString()}`,
    cookieValue: encodeStateCookie({
      state,
      verifier,
      createdAt: Date.now(),
    }),
  };
}

export function readGoogleOauthCookie(value: string | undefined) {
  return decodeStateCookie(value);
}

export async function exchangeGoogleCode(request: Request, code: string, verifier: string) {
  const discovery = await getGoogleDiscoveryDocument();
  const body = new URLSearchParams({
    code,
    client_id: getGoogleClientId(),
    client_secret: getGoogleClientSecret(),
    redirect_uri: getGoogleCallbackUrl(request),
    grant_type: "authorization_code",
    code_verifier: verifier,
  });

  const response = await fetch(discovery.token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Google token exchange failed.");
  }

  const data = (await response.json()) as {
    id_token?: string;
    access_token?: string;
  };

  if (!data.id_token) {
    throw new Error("Google did not return an id_token.");
  }

  return data.id_token;
}

export async function verifyGoogleIdToken(idToken: string) {
  const discovery = await getGoogleDiscoveryDocument();
  const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri));

  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: [discovery.issuer, "https://accounts.google.com"],
    audience: getGoogleClientId(),
  });

  const claims = payload as GoogleIdTokenClaims;
  if (!claims.sub) {
    throw new Error("Google identity is missing the subject claim.");
  }

  return claims;
}
