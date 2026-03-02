type Bucket = {
  count: number;
  windowStartMs: number;
  blockedUntilMs: number;
};

export type AgentApiRateLimitResult = {
  allowed: boolean;
  retryAfterMs: number;
  remaining: number;
  limit: number;
};

const buckets = new Map<string, Bucket>();

function parsePositiveInt(raw: string | undefined, fallback: number) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

const WINDOW_MS = parsePositiveInt(process.env.AGENT_API_RATE_LIMIT_WINDOW_MS, 60 * 1000);
const MAX_REQUESTS = parsePositiveInt(process.env.AGENT_API_RATE_LIMIT_MAX_REQUESTS, 120);
const BLOCK_MS = parsePositiveInt(process.env.AGENT_API_RATE_LIMIT_BLOCK_MS, 60 * 1000);

function nowMs() {
  return Date.now();
}

function getBucket(key: string, now: number) {
  const existing = buckets.get(key);
  if (!existing) {
    const created: Bucket = {
      count: 0,
      windowStartMs: now,
      blockedUntilMs: 0,
    };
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

export function consumeAgentApiRateLimit(key: string): AgentApiRateLimitResult {
  const now = nowMs();
  const bucket = getBucket(key, now);

  if (bucket.blockedUntilMs > now) {
    return {
      allowed: false,
      retryAfterMs: bucket.blockedUntilMs - now,
      remaining: 0,
      limit: MAX_REQUESTS,
    };
  }

  bucket.count += 1;
  if (bucket.count > MAX_REQUESTS) {
    bucket.blockedUntilMs = now + BLOCK_MS;
    return {
      allowed: false,
      retryAfterMs: BLOCK_MS,
      remaining: 0,
      limit: MAX_REQUESTS,
    };
  }

  return {
    allowed: true,
    retryAfterMs: 0,
    remaining: Math.max(0, MAX_REQUESTS - bucket.count),
    limit: MAX_REQUESTS,
  };
}
