type Bucket = {
  count: number;
  windowStartMs: number;
  blockedUntilMs: number;
};

const buckets = new Map<string, Bucket>();

function parsePositiveInt(raw: string | undefined, fallback: number) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

const WINDOW_MS = parsePositiveInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000);
const MAX_ATTEMPTS = parsePositiveInt(process.env.AUTH_RATE_LIMIT_MAX_ATTEMPTS, 10);
const BLOCK_MS = parsePositiveInt(process.env.AUTH_RATE_LIMIT_BLOCK_MS, 15 * 60 * 1000);

export type RateLimitResult = {
  allowed: boolean;
  retryAfterMs: number;
};

function nowMs() {
  return Date.now();
}

function getBucket(key: string, now: number) {
  const existing = buckets.get(key);
  if (!existing) {
    const created: Bucket = { count: 0, windowStartMs: now, blockedUntilMs: 0 };
    buckets.set(key, created);
    return created;
  }
  if (now - existing.windowStartMs > WINDOW_MS) {
    existing.count = 0;
    existing.windowStartMs = now;
    existing.blockedUntilMs = 0;
  }
  return existing;
}

export function checkAuthRateLimit(key: string): RateLimitResult {
  const now = nowMs();
  const bucket = getBucket(key, now);
  if (bucket.blockedUntilMs > now) {
    return {
      allowed: false,
      retryAfterMs: bucket.blockedUntilMs - now,
    };
  }
  return { allowed: true, retryAfterMs: 0 };
}

export function recordAuthFailure(key: string): RateLimitResult {
  const now = nowMs();
  const bucket = getBucket(key, now);
  bucket.count += 1;

  if (bucket.count >= MAX_ATTEMPTS) {
    bucket.blockedUntilMs = now + BLOCK_MS;
    return {
      allowed: false,
      retryAfterMs: BLOCK_MS,
    };
  }

  return { allowed: true, retryAfterMs: 0 };
}

export function clearAuthFailures(key: string) {
  buckets.delete(key);
}
