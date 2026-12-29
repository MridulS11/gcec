import { type NextRequest } from "next/server";

export const STATE_CHANGING_METHODS = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

const AUTH_COOKIE_NAMES = [
  "gcec_session",
  "gcec_totp_pending",
  "gcec_pw_reset",
  "gcec_otp_resend",
  "gcec_oauth_state",
];

function getExpectedHost(req: NextRequest): string {
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const rawHost = forwardedHost || req.headers.get("host")?.trim() || req.nextUrl.host;
  return rawHost.toLowerCase();
}

function hasAnyAuthCookie(req: NextRequest): boolean {
  return AUTH_COOKIE_NAMES.some((name) => Boolean(req.cookies.get(name)?.value));
}

export type CsrfCheckResult =
  | { ok: true }
  | { ok: false; reason: string; error: string };

/**
 * Validates Origin / Referer / Sec-Fetch-Site headers on state-changing API
 * requests (#51) to defend against CSRF beyond SameSite=Lax cookies.
 */
export function validateCsrfRequest(req: NextRequest): CsrfCheckResult {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    return { ok: true };
  }

  const secFetchSite =
    req.headers.get("sec-fetch-site")?.trim().toLowerCase() || null;
  if (secFetchSite === "cross-site") {
    return {
      ok: false,
      reason: "sec_fetch_site_cross_site",
      error: "Cross-site state-changing request blocked.",
    };
  }

  const expectedHost = getExpectedHost(req);
  const origin = req.headers.get("origin")?.trim() || null;
  const referer = req.headers.get("referer")?.trim() || null;

  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.host.toLowerCase() !== expectedHost) {
        return {
          ok: false,
          reason: "origin_host_mismatch",
          error: "Invalid request origin.",
        };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        reason: "origin_invalid_url",
        error: "Invalid request origin.",
      };
    }
  }

  if (secFetchSite === "same-site") {
    return {
      ok: false,
      reason: "sec_fetch_site_same_site_no_origin",
      error: "Cross-origin same-site request blocked.",
    };
  }

  if (referer) {
    try {
      const parsed = new URL(referer);
      if (parsed.host.toLowerCase() !== expectedHost) {
        return {
          ok: false,
          reason: "referer_host_mismatch",
          error: "Invalid request referer.",
        };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        reason: "referer_invalid_url",
        error: "Invalid request referer.",
      };
    }
  }

  if (secFetchSite === "same-origin") {
    return { ok: true };
  }

  if (hasAnyAuthCookie(req)) {
    return {
      ok: false,
      reason: "authenticated_missing_origin",
      error: "Missing Origin header on authenticated state-changing request.",
    };
  }

  return { ok: true };
}
