import { type NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { authRateLimits } from "@/db/schema";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  count: number;
}

/**
 * Extracts the client IP from trusted proxy headers only.
 * On Vercel, only `x-vercel-forwarded-for` (set by Vercel Edge) is trusted.
 * Outside Vercel, honours `TRUSTED_PROXY_HEADER` if configured, or the
 * rightmost hop of `x-forwarded-for` (closest proxy, not client-spoofable).
 */
export function getClientIp(req: NextRequest): string {
  if (process.env.VERCEL === "1") {
    const vercelIp = req.headers.get("x-vercel-forwarded-for");
    return vercelIp ? vercelIp.split(",")[0]!.trim() : "unknown";
  }

  const customHeader = process.env.TRUSTED_PROXY_HEADER?.trim().toLowerCase();
  if (customHeader) {
    const val = req.headers.get(customHeader);
    if (val) return val.split(",")[0]!.trim();
  }

  const vercelIp = req.headers.get("x-vercel-forwarded-for");
  if (vercelIp) return vercelIp.split(",")[0]!.trim();

  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1]!;
  }

  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  return "unknown";
}

/**
 * Atomically consumes one unit against a Postgres-backed rate-limit bucket.
 * Safe across concurrent requests and multiple serverless instances.
 */
export async function consumeRateLimit(params: {
  key: string;
  maxAttempts: number;
  windowSec: number;
  lockoutSec: number;
}): Promise<RateLimitResult> {
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const windowCutoff = new Date(nowMs - params.windowSec * 1000);
  const lockTarget = new Date(nowMs + params.lockoutSec * 1000);

  const [row] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .insert(authRateLimits)
      .values({
        key: params.key,
        count: 1,
        windowStart: now,
        lockedUntil: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: authRateLimits.key,
        set: {
          count: sql`CASE
            WHEN ${authRateLimits.lockedUntil} IS NOT NULL AND ${authRateLimits.lockedUntil} > ${now}
              THEN ${authRateLimits.count}
            WHEN ${authRateLimits.windowStart} <= ${windowCutoff}
              THEN 1
            ELSE ${authRateLimits.count} + 1
          END`,
          windowStart: sql`CASE
            WHEN ${authRateLimits.lockedUntil} IS NOT NULL AND ${authRateLimits.lockedUntil} > ${now}
              THEN ${authRateLimits.windowStart}
            WHEN ${authRateLimits.windowStart} <= ${windowCutoff}
              THEN ${now}
            ELSE ${authRateLimits.windowStart}
          END`,
          lockedUntil: sql`CASE
            WHEN ${authRateLimits.lockedUntil} IS NOT NULL AND ${authRateLimits.lockedUntil} > ${now}
              THEN ${authRateLimits.lockedUntil}
            WHEN ${authRateLimits.windowStart} <= ${windowCutoff}
              THEN NULL
            WHEN ${authRateLimits.count} + 1 > ${params.maxAttempts}
              THEN ${lockTarget}
            ELSE NULL
          END`,
          updatedAt: now,
        },
      })
      .returning(),
  );

  const lockedUntilMs = row?.lockedUntil?.getTime() ?? null;
  const isLocked = lockedUntilMs !== null && lockedUntilMs > nowMs;
  const count = row?.count ?? 1;

  if (isLocked || count > params.maxAttempts) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil(((lockedUntilMs ?? nowMs + params.lockoutSec * 1000) - nowMs) / 1000),
    );
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
      count,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, params.maxAttempts - count),
    retryAfterSec: 0,
    count,
  };
}

/**
 * Read-only check to see whether a rate-limit bucket is currently locked out.
 */
export async function isRateLimited(
  key: string,
): Promise<{ locked: boolean; retryAfterSec: number }> {
  const [row] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .select({ lockedUntil: authRateLimits.lockedUntil })
      .from(authRateLimits)
      .where(eq(authRateLimits.key, key))
      .limit(1),
  );

  const nowMs = Date.now();
  const lockedUntilMs = row?.lockedUntil?.getTime() ?? null;
  if (lockedUntilMs !== null && lockedUntilMs > nowMs) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
    };
  }

  return { locked: false, retryAfterSec: 0 };
}

/** Clears a rate-limit bucket after a successful verification. */
export async function clearRateLimit(key: string): Promise<void> {
  await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx.delete(authRateLimits).where(eq(authRateLimits.key, key)),
  );
}
