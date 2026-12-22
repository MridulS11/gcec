import crypto from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { otpTokens } from "@/db/schema";
import { buildOtpEmailContent, type EmailPortalType } from "./email-templates";

export type OtpPurpose = "LOGIN" | "SIGNUP" | "RESET_PASSWORD";

export interface OtpRecord {
  email: string;
  purpose: OtpPurpose;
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

interface OtpMetadata {
  pendingSession: OtpRecord["pendingSession"];
  resendCount: number;
  nextResendAt: number;
  lockedUntil: number | null;
}

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_RESEND_TRIES = 5;
const LOCKOUT_MS = 30 * 60 * 1000; // 30 minutes
const MAX_VERIFY_ATTEMPTS = 5;

function getScopedPurpose(
  portal: "STUDENT" | "INSTITUTE" | "A2A",
  purpose: OtpPurpose,
): string {
  return `${portal}:${purpose}`;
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

export async function sendBrevoOtpEmail(
  email: string,
  otp: string,
  purpose: OtpPurpose | string,
  options?: {
    portal?: EmailPortalType;
    recipientName?: string;
    appOrigin?: string;
  },
) {
  const apiKey = process.env.BREVO_KEY || process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM || "mridulsharma119@gmail.com";

  if (!apiKey) {
    return { sent: false, reason: "BREVO_KEY not configured" };
  }

  const { subject, htmlContent, textContent } = buildOtpEmailContent({
    otp,
    purpose,
    portal: options?.portal,
    recipientName: options?.recipientName,
    recipientEmail: email,
    appOrigin: options?.appOrigin,
  });

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: "GCEC · A2A Scholarship Portal", email: senderEmail },
        to: [
          {
            email,
            ...(options?.recipientName?.trim()
              ? { name: options.recipientName.trim() }
              : {}),
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { sent: false, reason: `Brevo ${res.status}: ${errText}` };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function requestOtp(params: {
  email: string;
  purpose: OtpPurpose;
  isResend?: boolean;
  appOrigin?: string;
  pendingSession: OtpRecord["pendingSession"];
}) {
  const now = Date.now();
  const email = params.email.trim().toLowerCase();
  const scopedPurpose = getScopedPurpose(
    params.pendingSession.portal,
    params.purpose,
  );

  const [existingRow] = await db
    .select()
    .from(otpTokens)
    .where(
      and(eq(otpTokens.email, email), eq(otpTokens.purpose, scopedPurpose)),
    )
    .orderBy(desc(otpTokens.createdAt))
    .limit(1);

  const existingMeta = existingRow?.metadata as Partial<OtpMetadata> | undefined;

  if (existingMeta?.lockedUntil && now < existingMeta.lockedUntil) {
    const retryAfterSec = Math.ceil((existingMeta.lockedUntil - now) / 1000);
    return {
      ok: false as const,
      status: 429,
      error: "Too many OTP requests. Please try again after 30 minutes.",
      retryAfterSec,
      locked: true,
    };
  }

  const isExpiredLockout = Boolean(
    existingMeta?.lockedUntil && now >= existingMeta.lockedUntil,
  );
  const hasActiveRow = Boolean(
    existingRow && !existingRow.used && !isExpiredLockout,
  );

  if (params.isResend) {
    if (!hasActiveRow || !existingMeta?.pendingSession) {
      return {
        ok: false as const,
        status: 400,
        error:
          "No active OTP session found. Please submit your email and password again.",
        retryAfterSec: 0,
        locked: false,
      };
    }

    if (existingMeta.nextResendAt && now < existingMeta.nextResendAt) {
      const retryAfterSec = Math.ceil((existingMeta.nextResendAt - now) / 1000);
      return {
        ok: false as const,
        status: 429,
        error: `Please wait ${retryAfterSec}s before requesting another OTP.`,
        retryAfterSec,
        locked: false,
      };
    }

    if ((existingMeta.resendCount ?? 1) >= MAX_RESEND_TRIES && existingRow) {
      const lockedMeta: OtpMetadata = {
        pendingSession: existingMeta.pendingSession,
        resendCount: existingMeta.resendCount ?? MAX_RESEND_TRIES,
        nextResendAt: now + LOCKOUT_MS,
        lockedUntil: now + LOCKOUT_MS,
      };
      await db
        .update(otpTokens)
        .set({ used: true, metadata: lockedMeta })
        .where(eq(otpTokens.id, existingRow.id));

      return {
        ok: false as const,
        status: 429,
        error: "Maximum 5 OTP tries reached. Locked for 30 minutes.",
        retryAfterSec: Math.ceil(LOCKOUT_MS / 1000),
        locked: true,
      };
    }
  }

  const prevCount =
    hasActiveRow && existingMeta?.resendCount ? existingMeta.resendCount : 0;
  const nextResendCount = params.isResend
    ? prevCount + 1
    : Math.max(1, prevCount);

  if (nextResendCount > MAX_RESEND_TRIES) {
    if (existingRow && existingMeta?.pendingSession) {
      const lockedMeta: OtpMetadata = {
        pendingSession: existingMeta.pendingSession,
        resendCount: existingMeta.resendCount ?? MAX_RESEND_TRIES,
        nextResendAt: now + LOCKOUT_MS,
        lockedUntil: now + LOCKOUT_MS,
      };
      await db
        .update(otpTokens)
        .set({ used: true, metadata: lockedMeta })
        .where(eq(otpTokens.id, existingRow.id));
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

  const pendingSession: OtpRecord["pendingSession"] = {
    ...params.pendingSession,
    passwordHash:
      params.pendingSession.passwordHash ??
      existingMeta?.pendingSession?.passwordHash,
  };

  // Invalidate any prior unused OTP tokens for this email + portal + purpose
  await db
    .update(otpTokens)
    .set({ used: true })
    .where(
      and(
        eq(otpTokens.email, email),
        eq(otpTokens.purpose, scopedPurpose),
        eq(otpTokens.used, false),
      ),
    );

  const metadata: OtpMetadata = {
    pendingSession,
    resendCount: nextResendCount,
    nextResendAt: now + cooldownSec * 1000,
    lockedUntil: null,
  };

  await db.insert(otpTokens).values({
    email,
    otpHash: hashOtp(otp),
    purpose: scopedPurpose,
    attempts: 0,
    used: false,
    metadata,
    expiresAt: new Date(now + OTP_TTL_MS),
  });

  const mailResult = await sendBrevoOtpEmail(email, otp, params.purpose, {
    portal: params.pendingSession.portal,
    recipientName: params.pendingSession.name,
    appOrigin: params.appOrigin,
  });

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

export async function verifyOtp(params: {
  email: string;
  purpose: OtpPurpose;
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  otp: string;
}) {
  const now = Date.now();
  const email = params.email.trim().toLowerCase();
  const scopedPurpose = getScopedPurpose(params.portal, params.purpose);

  const [record] = await db
    .select()
    .from(otpTokens)
    .where(
      and(
        eq(otpTokens.email, email),
        eq(otpTokens.purpose, scopedPurpose),
        eq(otpTokens.used, false),
      ),
    )
    .orderBy(desc(otpTokens.createdAt))
    .limit(1);

  if (!record) {
    return {
      ok: false as const,
      error: "No active OTP found. Please request a new one.",
    };
  }

  if (now > record.expiresAt.getTime()) {
    await db
      .update(otpTokens)
      .set({ used: true })
      .where(eq(otpTokens.id, record.id));
    return {
      ok: false as const,
      error: "OTP has expired. Please request a new one.",
    };
  }

  if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
    await db
      .update(otpTokens)
      .set({ used: true })
      .where(eq(otpTokens.id, record.id));
    return {
      ok: false as const,
      error: "Too many invalid OTP attempts. Request a new OTP.",
    };
  }

  const actualBuf = Buffer.from(hashOtp(params.otp.trim()), "hex");
  const expectedBuf = Buffer.from(record.otpHash, "hex");
  const matches =
    actualBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(actualBuf, expectedBuf);

  if (!matches) {
    const nextAttempts = record.attempts + 1;
    await db
      .update(otpTokens)
      .set({
        attempts: nextAttempts,
        used: nextAttempts >= MAX_VERIFY_ATTEMPTS,
      })
      .where(eq(otpTokens.id, record.id));
    return {
      ok: false as const,
      error: "Invalid OTP. Please check and try again.",
    };
  }

  // Atomic single-use claim
  const [claimed] = await db
    .update(otpTokens)
    .set({ used: true })
    .where(and(eq(otpTokens.id, record.id), eq(otpTokens.used, false)))
    .returning({ id: otpTokens.id });

  if (!claimed) {
    return {
      ok: false as const,
      error: "OTP has already been used. Please request a new one.",
    };
  }

  const meta = record.metadata as Partial<OtpMetadata> | undefined;
  if (!meta?.pendingSession) {
    return {
      ok: false as const,
      error: "OTP session data is incomplete. Please try again.",
    };
  }

  return { ok: true as const, pendingSession: meta.pendingSession };
}
