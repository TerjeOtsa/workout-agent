export function getClientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() ?? "unknown";
  }
  const realIp = request.headers.get("x-real-ip");
  return realIp?.trim() || "unknown";
}

function getAllowedOrigins() {
  const raw = process.env.APP_ORIGIN ?? "";
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function isTrustedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) {
    return true;
  }

  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.length > 0) {
    return allowedOrigins.includes(origin);
  }

  const host = request.headers.get("host");
  if (!host) {
    return true;
  }

  const candidates = [`https://${host}`, `http://${host}`];
  return candidates.includes(origin);
}

export function getPreferredAppOrigin(request: Request) {
  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.length > 0) {
    return allowedOrigins[0];
  }

  const forwardedProto = request.headers.get("x-forwarded-proto");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const protocol = forwardedProto?.split(",")[0]?.trim() || "http";
    return `${protocol}://${host}`;
  }

  return new URL(request.url).origin;
}
