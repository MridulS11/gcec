import { verifyCustomCaptchaToken } from "./custom-captcha";

export function getTurnstileSiteKey(): string {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    process.env.TURNSTILE_SITE_KEY?.trim() ||
    "gcec-custom-captcha";
}

export async function verifyTurnstileToken(params: {
  token: unknown;
  remoteIp?: string | null;
  expectedAction?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  const tokenStr = typeof params.token === "string" ? params.token.trim() : "";

  if (secretKey) {
    if (!tokenStr) {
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
          signal: AbortSignal.timeout(8000),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        action?: string;
      } | null;
      if (!res.ok || !data?.success) {
        return {
          ok: false,
          error: "Human verification failed. Please retry.",
        };
      }
      if (
        params.expectedAction &&
        data.action &&
        data.action !== params.expectedAction
      ) {
        return {
          ok: false,
          error: "Verification mismatch. Please refresh and retry.",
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
