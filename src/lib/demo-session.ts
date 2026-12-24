import crypto from "crypto";
import { cookies } from "next/headers";
import { isDbSessionActive } from "./session-store";
import { isQuickLoginEnabled } from "./quick-login";

/** Authenticated session claims encoded inside the signed `gcec_session` cookie. */
export interface SessionPayload {
  userId: string;
  sid?: string;
  name: string;
  email: string;
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  role: string;
  organizationLabel: string;
  exp: number;
}

const COOKIE_NAME = "gcec_session";

function getSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET environment variable is required.");
  }
  return secret;
}

/**
 * Creates an HMAC-SHA256 signed session token (`base64url(payload).sig`)
 * valid for 8 hours. No server-side lookup is required to verify integrity.
 */
export function signSessionToken(payload: Omit<SessionPayload, "exp">): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 8, // 8 hours
  };
  const data = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

/**
 * Validates token signature (constant-time) and expiration before decoding claims.
 * Returns `null` if missing, tampered, malformed, or expired.
 */
export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8"),
    ) as SessionPayload;
    if (Date.now() > parsed.exp) return null;
    if (typeof parsed.userId !== "string") return null;
    if (!parsed.userId.startsWith("user-")) {
      if (!parsed.userId.startsWith("demo-") || !isQuickLoginEnabled()) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Reads and verifies the current portal session from Next.js request cookies.
 * For real DB-backed users (`user-<id>`), also verifies the session row is still
 * active and unrevoked in Postgres and the user has not been deactivated.
 */
export async function getServerSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const payload = verifySessionToken(cookieStore.get(COOKIE_NAME)?.value);
  if (!payload) return null;

  if (payload.userId.startsWith("user-")) {
    const dbUserId = Number(payload.userId.slice(5));
    if (!Number.isInteger(dbUserId) || dbUserId <= 0 || !payload.sid) {
      return null;
    }
    const active = await isDbSessionActive(payload.sid, dbUserId);
    if (!active) return null;
  } else if (!payload.userId.startsWith("demo-") || !isQuickLoginEnabled()) {
    return null;
  }

  return payload;
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;

export const PASSWORD_RESET_COOKIE_NAME = "gcec_pw_reset";

/** Short-lived (10 min) HMAC-signed cookie proving OTP verification for password reset. */
export interface PasswordResetPayload {
  purpose: "RESET_PASSWORD";
  email: string;
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  userCategory: "APPLICANT" | "INSTITUTE_STAFF" | "A2A_STAFF";
  exp: number;
}

export function signPasswordResetToken(
  payload: Omit<PasswordResetPayload, "purpose" | "exp">,
): string {
  const fullPayload: PasswordResetPayload = {
    purpose: "RESET_PASSWORD",
    ...payload,
    exp: Date.now() + 1000 * 60 * 10, // 10 minutes
  };
  const data = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`pwreset:${data}`)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyPasswordResetToken(
  token: string | undefined,
): PasswordResetPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(`pwreset:${data}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8"),
    ) as PasswordResetPayload;
    if (parsed.purpose !== "RESET_PASSWORD") return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const TOTP_LOGIN_COOKIE_NAME = "gcec_totp_login";

export interface TotpLoginPayload {
  purpose: "TOTP_LOGIN";
  jti: string;
  dbUserId: number;
  name: string;
  email: string;
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  role: string;
  organizationLabel: string;
  redirectTo: string;
  exp: number;
}

export function signTotpLoginToken(
  payload: Omit<TotpLoginPayload, "purpose" | "exp">,
): string {
  const fullPayload: TotpLoginPayload = {
    purpose: "TOTP_LOGIN",
    ...payload,
    exp: Date.now() + 1000 * 60 * 5, // 5 minutes
  };
  const data = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`totplogin:${data}`)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyTotpLoginToken(
  token: string | undefined,
): TotpLoginPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(`totplogin:${data}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8"),
    ) as TotpLoginPayload;
    if (parsed.purpose !== "TOTP_LOGIN") return null;
    if (typeof parsed.jti !== "string" || parsed.jti.length === 0) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const OTP_RESEND_COOKIE_NAME = "gcec_otp_resend";

export interface OtpResendPayload {
  purpose: "LOGIN" | "SIGNUP" | "RESET_PASSWORD";
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  email: string;
  exp: number;
}

/** Signs a short-lived cookie binding OTP resends to the initiating browser. */
export function signOtpResendToken(params: {
  email: string;
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  purpose: "LOGIN" | "SIGNUP" | "RESET_PASSWORD";
}): string {
  const payload: OtpResendPayload = {
    email: params.email.trim().toLowerCase(),
    portal: params.portal,
    purpose: params.purpose,
    exp: Date.now() + 10 * 60 * 1000,
  };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`otpresend:${data}`)
    .digest("base64url");
  return `${data}.${sig}`;
}

/** Verifies the browser-bound OTP resend cookie. */
export function verifyOtpResendToken(
  token: string | undefined,
): OtpResendPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(`otpresend:${data}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8"),
    ) as OtpResendPayload;
    if (!parsed.email || !parsed.portal || !parsed.purpose) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
