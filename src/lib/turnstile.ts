import { verifyCustomCaptchaToken } from "./custom-captcha";

function normalizeHostname(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    return new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`)
      .hostname;
  } catch {
    return trimmed.replace(/\/.*$/, "").replace(/:\d+$/, "");
  }
}

function getExpectedTurnstileHostnames(): Set<string> {
  const isProd = process.env.NODE_ENV === "production";
  const configured = (process.env.TURNSTILE_HOSTNAMES ?? "")
    .split(",")
    .map(normalizeHostname)
    .filter(Boolean);

  if (configured.length > 0) {
    const filtered = isProd
      ? configured.filter((h) => h !== "localhost" && h !== "127.0.0.1")
      : configured;
    return new Set(filtered);
  }

  if (!isProd) {
    return new Set(["localhost", "127.0.0.1"]);
  }

  const vercelHosts = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ]
    .filter((v): v is string => typeof v === "string" && Boolean(v.trim()))
    .map(normalizeHostname)
    .filter((h) => h && h !== "localhost" && h !== "127.0.0.1");

  return new Set(vercelHosts);
}

export function getTurnstileSiteKey(): string {
  return (
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    process.env.TURNSTILE_SITE_KEY?.trim() ||
    "gcec-custom-captcha"
  );
}

export async function verifyTurnstileToken(params: {
  token: unknown;
  remoteIp?: string | null;
  expectedAction?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const secretKey =
    process.env.TURNSTILE_SECRET_KEY?.trim() ||
    process.env.TURNSTILE_SECRET?.trim();
  const tokenStr = typeof params.token === "string" ? params.token.trim() : "";

  if (secretKey) {
    const expectedHostnames = getExpectedTurnstileHostnames();
    if (!tokenStr || tokenStr.length > 2048 || expectedHostnames.size === 0) {
      return {
        ok: false,
        error: "Please complete human verification.",
      };
    }
    try {
      const form = new URLSearchParams({
        secret: secretKey,
        response: tokenStr,
      });
      if (params.remoteIp && params.remoteIp !== "unknown") {
        form.set("remoteip", params.remoteIp);
      }
      const res = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!res.ok) {
        return {
          ok: false,
          error: "Human verification failed. Please retry.",
        };
      }
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        action?: string;
        hostname?: string;
      } | null;
      if (data?.success !== true) {
        return {
          ok: false,
          error: "Human verification failed. Please retry.",
        };
      }
      if (params.expectedAction && data.action !== params.expectedAction) {
        return {
          ok: false,
          error: "Verification mismatch. Please refresh and retry.",
        };
      }
      const verifiedHost =
        typeof data.hostname === "string"
          ? normalizeHostname(data.hostname)
          : "";
      if (!verifiedHost || !expectedHostnames.has(verifiedHost)) {
        return {
          ok: false,
          error: "Human verification hostname mismatch. Please retry.",
        };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: "Unable to verify CAPTCHA right now. Please retry.",
      };
    }
  }

  return await verifyCustomCaptchaToken({
    token: params.token,
    expectedAction: params.expectedAction,
  });
}
