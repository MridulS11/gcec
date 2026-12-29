import { NextResponse, type NextRequest } from "next/server";
import { STATE_CHANGING_METHODS, validateCsrfRequest } from "@/lib/csrf";
import { enforcePayloadLimit } from "@/lib/payload-limits";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";

export const config = {
  matcher: ["/api/:path*"],
};

const DEDICATED_WRITE_LIMIT_PREFIXES = [
  "/api/auth/otp/",
  "/api/auth/captcha",
  "/api/auth/reset-password",
  "/api/auth/authenticator/login-verify",
  "/api/auth/authenticator/verify",
  "/api/auth/authenticator/disconnect",
  "/api/images/upload",
  "/api/student/upload",
  "/api/institute/upload",
];

const SKIP_GET_LIMIT_PREFIXES = [
  "/api/health",
  "/api/auth/public-config",
  "/api/auth/authenticator/status",
  "/api/locations/pincode",
];

const GET_WINDOW_MS = 60_000;
const GET_MAX_PER_WINDOW = 180;
const MAX_TRACKED_IPS = 2_000;

const getBuckets = new Map<string, { count: number; windowStart: number }>();

function checkInMemoryGetLimit(ip: string): {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
} {
  const now = Date.now();

  if (getBuckets.size > MAX_TRACKED_IPS) {
    for (const [key, entry] of getBuckets.entries()) {
      if (now - entry.windowStart >= GET_WINDOW_MS) {
        getBuckets.delete(key);
      }
    }
  }

  const existing = getBuckets.get(ip);
  if (!existing || now - existing.windowStart >= GET_WINDOW_MS) {
    getBuckets.set(ip, { count: 1, windowStart: now });
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: GET_MAX_PER_WINDOW - 1,
    };
  }

  existing.count += 1;
  if (existing.count > GET_MAX_PER_WINDOW) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((existing.windowStart + GET_WINDOW_MS - now) / 1000),
    );
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, GET_MAX_PER_WINDOW - existing.count),
  };
}

function getRouteGroup(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  return parts.slice(0, 3).join("/");
}

export async function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const method = req.method.toUpperCase();

  // 1. CSRF Origin / Sec-Fetch-Site validation (#51)
  const csrf = validateCsrfRequest(req);
  if (!csrf.ok) {
    console.warn("[csrf] blocked request", {
      method,
      pathname,
      reason: csrf.reason,
    });
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  // 2. Request payload size bounds (#10, #11, #77)
  const sizeCheck = await enforcePayloadLimit(req);
  if (!sizeCheck.ok) {
    return NextResponse.json(
      { error: sizeCheck.error },
      { status: sizeCheck.status },
    );
  }

  const clientIp = getClientIp(req);

  // 3a. Postgres-backed rate limiting for portal form/CRUD writes (#1, #2)
  if (STATE_CHANGING_METHODS.has(method)) {
    const hasDedicatedLimiter = DEDICATED_WRITE_LIMIT_PREFIXES.some((p) =>
      pathname.startsWith(p),
    );
    if (!hasDedicatedLimiter) {
      const isDocLifecycle = pathname.startsWith(
        "/api/audit/document-lifecycle",
      );
      const maxAttempts = isDocLifecycle ? 120 : 60;
      const routeGroup = getRouteGroup(pathname);
      const limit = await consumeRateLimit({
        key: `api-write:${clientIp}:${routeGroup}`,
        maxAttempts,
        windowSec: 60,
        lockoutSec: 60,
      });

      if (!limit.allowed) {
        return NextResponse.json(
          {
            error: `Too many requests. Please wait ${limit.retryAfterSec}s before trying again.`,
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(limit.retryAfterSec),
              "X-RateLimit-Remaining": "0",
            },
          },
        );
      }

      const res = NextResponse.next();
      res.headers.set("X-RateLimit-Remaining", String(limit.remaining));
      return res;
    }

    return NextResponse.next();
  }

  // 3b. Lightweight in-memory GET flood protection (zero extra DB RTT)
  if (
    method === "GET" &&
    !SKIP_GET_LIMIT_PREFIXES.some((p) => pathname.startsWith(p))
  ) {
    const getLimit = checkInMemoryGetLimit(clientIp);
    if (!getLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many requests. Please wait ${getLimit.retryAfterSec}s before trying again.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(getLimit.retryAfterSec),
            "X-RateLimit-Remaining": "0",
          },
        },
      );
    }
  }

  return NextResponse.next();
}
