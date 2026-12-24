import { verifyCustomCaptchaToken } from "./custom-captcha";

export function getTurnstileSiteKey(): string {
  return "gcec-custom-captcha";
}

export async function verifyTurnstileToken(params: {
  token: unknown;
  remoteIp?: string | null;
  expectedAction?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  return await verifyCustomCaptchaToken({
    token: params.token,
    expectedAction: params.expectedAction,
  });
}
