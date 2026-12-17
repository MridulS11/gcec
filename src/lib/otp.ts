import crypto from "crypto";

export interface OtpRecord {
  email: string;
  purpose: "LOGIN" | "SIGNUP";
  otpHash: string;
  expiresAt: number;
  verifyAttempts: number;
  resendCount: number;
  nextResendAt: number;
  lockedUntil: number | null;
  pendingSession: {
    name: string;
    portal: "STUDENT" | "INSTITUTE" | "A2A";
    role: string;
    organizationLabel: string;
    passwordHash?: string;
  };
}

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_RESEND_TRIES = 5;
const LOCKOUT_MS = 30 * 60 * 1000; // 30 minutes
const MAX_VERIFY_ATTEMPTS = 5;

const globalForOtp = globalThis as unknown as {
  otpStore: Map<string, OtpRecord> | undefined;
};

const otpStore = globalForOtp.otpStore ?? new Map<string, OtpRecord>();
globalForOtp.otpStore = otpStore;

function storeKey(
  email: string,
  purpose: "LOGIN" | "SIGNUP",
  portal: "STUDENT" | "INSTITUTE" | "A2A",
): string {
  return `${portal}:${purpose}:${email.trim().toLowerCase()}`;
}

function hashOtp(otp: string): string {
  return crypto.createHash("sha256").update(otp).digest("hex");
}

/**
 * Progressive cooldown:
 * - Resend 1: 60s
 * - Resend 2: 90s
 * - Resend 3: 120s
 * - Resend 4: 150s
 * - Resend 5: 180s
 * - After 5 tries: 30-minute lockout
 */
export function getCooldownSeconds(resendCount: number): number {
  return 60 + Math.max(0, resendCount - 1) * 30;
}

export async function sendBrevoOtpEmail(email: string, otp: string, purpose: string) {
  const apiKey = process.env.BREVO_KEY || process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM || "mridulsharma119@gmail.com";

  if (!apiKey) {
    return { sent: false, reason: "BREVO_KEY not configured" };
  }

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: "GCEC A2A Portal", email: senderEmail },
        to: [{ email }],
        subject: `Your A2A Portal ${purpose === "SIGNUP" ? "Sign Up" : "Login"} OTP`,
        htmlContent: `<p>Your one-time verification code is <strong>${otp}</strong>.</p><p>This code expires in 5 minutes. Do not share it with anyone.</p>`,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { sent: false, reason: `Brevo ${res.status}: ${errText}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : "Network error" };
  }
}

export async function requestOtp(params: {
  email: string;
  purpose: "LOGIN" | "SIGNUP";
  isResend?: boolean;
  pendingSession: OtpRecord["pendingSession"];
}) {
  const now = Date.now();
  const key = storeKey(params.email, params.purpose, params.pendingSession.portal);
  const existing = otpStore.get(key);

  if (existing?.lockedUntil && now < existing.lockedUntil) {
    const retryAfterSec = Math.ceil((existing.lockedUntil - now) / 1000);
    return {
      ok: false as const,
      status: 429,
      error: "Too many OTP requests. Please try again after 30 minutes.",
      retryAfterSec,
      locked: true,
    };
  }

  // Clear expired lockout
  const activeExisting =
    existing && existing.lockedUntil && now >= existing.lockedUntil ? undefined : existing;

  if (activeExisting && params.isResend) {
    if (now < activeExisting.nextResendAt) {
      const retryAfterSec = Math.ceil((activeExisting.nextResendAt - now) / 1000);
      return {
        ok: false as const,
        status: 429,
        error: `Please wait ${retryAfterSec}s before requesting another OTP.`,
        retryAfterSec,
        locked: false,
      };
    }

    if (activeExisting.resendCount >= MAX_RESEND_TRIES) {
      activeExisting.lockedUntil = now + LOCKOUT_MS;
      otpStore.set(key, activeExisting);
      return {
        ok: false as const,
        status: 429,
        error: "Maximum 5 OTP tries reached. Locked for 30 minutes.",
        retryAfterSec: Math.ceil(LOCKOUT_MS / 1000),
        locked: true,
      };
    }
  }

  const nextResendCount = activeExisting
    ? params.isResend
      ? activeExisting.resendCount + 1
      : activeExisting.resendCount
    : 1;

  if (nextResendCount > MAX_RESEND_TRIES) {
    const lockedUntil = now + LOCKOUT_MS;
    if (activeExisting) {
      activeExisting.lockedUntil = lockedUntil;
      otpStore.set(key, activeExisting);
    }
    return {
      ok: false as const,
      status: 429,
      error: "Maximum 5 OTP tries reached. Locked for 30 minutes.",
      retryAfterSec: Math.ceil(LOCKOUT_MS / 1000),
      locked: true,
    };
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const cooldownSec = getCooldownSeconds(nextResendCount);

  const pendingSession = {
    ...params.pendingSession,
    passwordHash:
      params.pendingSession.passwordHash ??
      activeExisting?.pendingSession.passwordHash,
  };

  const record: OtpRecord = {
    email: params.email.trim().toLowerCase(),
    purpose: params.purpose,
    otpHash: hashOtp(otp),
    expiresAt: now + OTP_TTL_MS,
    verifyAttempts: 0,
    resendCount: nextResendCount,
    nextResendAt: now + cooldownSec * 1000,
    lockedUntil: null,
    pendingSession,
  };

  otpStore.set(key, record);

  const mailResult = await sendBrevoOtpEmail(record.email, otp, params.purpose);

  return {
    ok: true as const,
    cooldownSec,
    triesUsed: nextResendCount,
    maxTries: MAX_RESEND_TRIES,
    expiresInSec: Math.floor(OTP_TTL_MS / 1000),
    emailSent: mailResult.sent,
    mailNote: mailResult.sent ? undefined : mailResult.reason,
  };
}

export function verifyOtp(params: {
  email: string;
  purpose: "LOGIN" | "SIGNUP";
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  otp: string;
}) {
  const now = Date.now();
  const key = storeKey(params.email, params.purpose, params.portal);
  const record = otpStore.get(key);

  if (!record) {
    return { ok: false as const, error: "No active OTP found. Please request a new one." };
  }

  if (now > record.expiresAt) {
    otpStore.delete(key);
    return { ok: false as const, error: "OTP has expired. Please request a new one." };
  }

  if (record.verifyAttempts >= MAX_VERIFY_ATTEMPTS) {
    otpStore.delete(key);
    return { ok: false as const, error: "Too many invalid OTP attempts. Request a new OTP." };
  }

  if (hashOtp(params.otp.trim()) !== record.otpHash) {
    record.verifyAttempts += 1;
    otpStore.set(key, record);
    return { ok: false as const, error: "Invalid OTP. Please check and try again." };
  }

  // Single-use: invalidate immediately
  otpStore.delete(key);
  return { ok: true as const, pendingSession: record.pendingSession };
}
