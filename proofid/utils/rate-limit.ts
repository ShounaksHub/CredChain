import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { checkLocalRateLimitAtomic, isLocalDbAllowed } from "@/lib/server/store";

export type LimitType = "auth" | "write" | "read";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

function getConfig(key: string, defaultVal: string): string {
  return process.env[key] || defaultVal;
}

function parseWindowSeconds(windowStr: string): number {
  const parts = windowStr.trim().split(/\s+/);
  const val = parts.length > 0 ? parseInt(parts[0], 10) : 60;
  return Number.isNaN(val) || val <= 0 ? 60 : val;
}

const limitConfigs: Record<LimitType, { count: number; windowStr: string; windowMs: number }> = {
  auth: {
    count: parseInt(getConfig("RATE_LIMIT_AUTH_REQ", "5"), 10),
    windowStr: getConfig("RATE_LIMIT_AUTH_WINDOW", "60 s"),
    windowMs: parseWindowSeconds(getConfig("RATE_LIMIT_AUTH_WINDOW", "60 s")) * 1000,
  },
  write: {
    count: parseInt(getConfig("RATE_LIMIT_WRITE_REQ", "10"), 10),
    windowStr: getConfig("RATE_LIMIT_WRITE_WINDOW", "60 s"),
    windowMs: parseWindowSeconds(getConfig("RATE_LIMIT_WRITE_WINDOW", "60 s")) * 1000,
  },
  read: {
    count: parseInt(getConfig("RATE_LIMIT_READ_REQ", "100"), 10),
    windowStr: getConfig("RATE_LIMIT_READ_WINDOW", "60 s"),
    windowMs: parseWindowSeconds(getConfig("RATE_LIMIT_READ_WINDOW", "60 s")) * 1000,
  },
};

const redisLimiters = redis
  ? {
      auth: new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limitConfigs.auth.count, limitConfigs.auth.windowStr as any),
        analytics: true,
        prefix: "credchain-rl-auth",
      }),
      write: new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limitConfigs.write.count, limitConfigs.write.windowStr as any),
        analytics: true,
        prefix: "credchain-rl-write",
      }),
      read: new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limitConfigs.read.count, limitConfigs.read.windowStr as any),
        analytics: true,
        prefix: "credchain-rl-read",
      }),
    }
  : null;

/**
 * Extracts client IP strictly from trusted proxy headers when explicitly configured.
 * Arbitrary client-supplied x-forwarded-for headers are ignored to prevent spoofing.
 */
export function getTrustedClientIp(request: Request): string {
  if (process.env.VERCEL === "1") {
    const vercelIp = request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-real-ip");
    if (vercelIp) return vercelIp.split(",")[0].trim();
  }

  if (process.env.TRUST_PROXY === "1") {
    const realIp = request.headers.get("x-real-ip");
    if (realIp) return realIp.trim();
    const xff = request.headers.get("x-forwarded-for");
    if (xff) {
      // Take the right-most untrusted hop added by the trusted reverse proxy
      const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
  }

  // In untrusted/direct environments, do not allow x-forwarded-for rotation to split buckets
  return "direct";
}

export function buildRateLimitKey(request: Request, routePrefix: string, walletAddress?: string): string {
  const ip = getTrustedClientIp(request);
  return walletAddress
    ? `${routePrefix}:${ip}:${walletAddress.toLowerCase()}`
    : `${routePrefix}:${ip}`;
}

export function buildRateLimitHeaders(res: {
  limit: number;
  remaining: number;
  resetTime: number;
}): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(res.limit),
    "X-RateLimit-Remaining": String(res.remaining),
    "Retry-After": String(Math.max(0, Math.ceil((res.resetTime - Date.now()) / 1000))),
  };
}

export async function rateLimit(
  identifier: string,
  type: LimitType
): Promise<{ success: boolean; limit: number; remaining: number; resetTime: number }> {
  const cfg = limitConfigs[type];

  if (redisLimiters) {
    try {
      const { success, limit, remaining, reset } = await redisLimiters[type].limit(identifier);
      return { success, limit, remaining, resetTime: reset };
    } catch {
      // Security-sensitive endpoints (auth, write) fail closed in production if Redis is down
      if (type !== "read" && !isLocalDbAllowed()) {
        return { success: false, limit: cfg.count, remaining: 0, resetTime: Date.now() + 60_000 };
      }
    }
  }

  if (!isLocalDbAllowed()) {
    // Production without Redis: fail closed on auth/write
    if (type !== "read") {
      return { success: false, limit: cfg.count, remaining: 0, resetTime: Date.now() + 60_000 };
    }
  }

  return checkLocalRateLimitAtomic(identifier, cfg.count, cfg.windowMs);
}
