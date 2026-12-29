import { lt } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { idempotencyKeys } from "@/db/schema";
import { consumeRateLimit } from "./rate-limit";

/**
 * Optional `Idempotency-Key` replay guard backed by Postgres (#84).
 * When the client omits the header, returns `{ ok: true }` so existing callers keep working.
 * When provided, atomically claims `(scope:key)` for `ttlSec` seconds and rejects duplicates.
 */
export async function claimIdempotencyKey(
  scope: string,
  headerValue: string | null,
  ttlSec = 600,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const raw = headerValue?.trim();
  if (!raw) return { ok: true };
  if (raw.length > 128) {
    return { ok: false, error: "Invalid Idempotency-Key header." };
  }

  const key = `${scope}:${raw}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSec * 1000);

  const claimed = await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx.delete(idempotencyKeys).where(lt(idempotencyKeys.expiresAt, now));
    const rows = await tx
      .insert(idempotencyKeys)
      .values({ key, expiresAt })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    return rows.length > 0;
  });

  if (!claimed) {
    return {
      ok: false,
      error: "Duplicate request detected. This action has already been submitted.",
    };
  }
  return { ok: true };
}

/**
 * Short-window burst/concurrency guard for write-heavy endpoints (#12).
 * Prevents parallel duplicate submissions and resource exhaustion.
 */
export async function checkWriteBurstGuard(params: {
  key: string;
  maxInWindow?: number;
  windowSec?: number;
}): Promise<{ allowed: true } | { allowed: false; retryAfterSec: number }> {
  const windowSec = params.windowSec ?? 10;
  const maxInWindow = params.maxInWindow ?? 5;
  const res = await consumeRateLimit({
    key: `burst:${params.key}`,
    maxAttempts: maxInWindow,
    windowSec,
    lockoutSec: windowSec,
  });
  if (!res.allowed) {
    return { allowed: false, retryAfterSec: res.retryAfterSec };
  }
  return { allowed: true };
}
