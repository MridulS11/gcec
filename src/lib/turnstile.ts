export function getTurnstileSiteKey(): string {
  return (
    process.env.TURNSTILE_SITE_KEY ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
    ""
  ).trim();
}

function getTurnstileSecretKey(): string {
  return (
    process.env.TURNSTILE_SECRET_KEY ||
    process.env.TURNSTILE_SECRET ||
    ""
  ).trim();
}

function getExpectedHostnames(): Set<string> {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
}

interface TurnstileSiteverifyResponse {
  success?: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
}

export async function verifyTurnstileToken(params: {
  token: unknown;
  remoteIp?: string | null;
  expectedAction?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const secret = getTurnstileSecretKey();
  if (!secret) {
    return {
      ok: false,
      error: "CAPTCHA verification is not configured on the server.",
    };
  }

  const token = params.token;
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
    return {
      ok: false,
      error: "Please complete the CAPTCHA verification before signing up.",
    };
  }

  const bodyParams = new URLSearchParams({
    secret,
    response: token,
  });
  if (params.remoteIp) {
    bodyParams.set("remoteip", params.remoteIp);
  }

  let result: TurnstileSiteverifyResponse;
  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(10_000),
        body: bodyParams,
      },
    );
    if (!res.ok) {
      return {
        ok: false,
        error: "CAPTCHA verification service returned an error. Please retry.",
      };
    }
    result = (await res.json()) as TurnstileSiteverifyResponse;
  } catch {
    return {
      ok: false,
      error: "Unable to verify CAPTCHA right now. Please try again.",
    };
  }

  if (result.success !== true) {
    return {
      ok: false,
      error: "CAPTCHA verification failed or expired. Please try again.",
    };
  }

  if (
    params.expectedAction &&
    result.action &&
    result.action !== params.expectedAction
  ) {
    return {
      ok: false,
      error: "CAPTCHA action mismatch. Please refresh and try again.",
    };
  }

  const allowedHostnames = getExpectedHostnames();
  if (
    allowedHostnames.size > 0 &&
    (!result.hostname ||
      !allowedHostnames.has(result.hostname.trim().toLowerCase()))
  ) {
    return {
      ok: false,
      error: "CAPTCHA hostname verification failed.",
    };
  }

  return { ok: true };
}
