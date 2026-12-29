import crypto from "crypto";
import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { otpTokens } from "@/db/schema";
import {
  buildCompleteRegistrationReminderEmailContent,
  buildLoginAlertEmailContent,
  buildMfaChangeEmailContent,
  buildOtpEmailContent,
  type EmailPortalType,
} from "./email-templates";
import { clearRateLimit, consumeRateLimit } from "./rate-limit";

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
  },
) {
  const apiKey = process.env.BREVO_KEY || process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM || "noreply@gcec-a2a.example.org";

  if (!apiKey) {
    return { sent: false, reason: "BREVO_KEY not configured" };
  }

  const { subject, htmlContent, textContent } = buildOtpEmailContent({
    otp,
    purpose,
    portal: options?.portal,
    recipientName: options?.recipientName,
    recipientEmail: email,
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
      signal: AbortSignal.timeout(8000),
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

export async function sendBrevoLoginAlertEmail(
  email: string,
  params: {
    portal?: EmailPortalType;
    recipientName?: string;
    recipientEmail: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
) {
  const apiKey = process.env.BREVO_KEY || process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM || "noreply@gcec-a2a.example.org";
  if (!apiKey) return { sent: false, reason: "BREVO_KEY not configured" };

  const { subject, htmlContent, textContent } = buildLoginAlertEmailContent({
    ...params,
    recipientEmail: params.recipientEmail || email,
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
            ...(params.recipientName?.trim()
              ? { name: params.recipientName.trim() }
              : {}),
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return { sent: res.ok };
  } catch (err) {
    console.error("[email] sendBrevoLoginAlertEmail failed:", err);
    return { sent: false };
  }
}

export async function sendBrevoRegistrationReminderEmail(
  email: string,
  params: {
    recipientName: string;
    recipientEmail: string;
    portalUrl: string;
  },
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.BREVO_KEY || process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM || "noreply@gcec-a2a.example.org";
  if (!apiKey) {
    return { sent: false, reason: "Email service is not configured." };
  }

  const { subject, htmlContent, textContent } =
    buildCompleteRegistrationReminderEmailContent({
      ...params,
      recipientEmail: params.recipientEmail || email,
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
            ...(params.recipientName.trim()
              ? { name: params.recipientName.trim() }
              : {}),
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { sent: false, reason: `Email provider error (HTTP ${res.status}).` };
    }
    return { sent: true };
  } catch (err) {
    console.error("[email] sendBrevoRegistrationReminderEmail failed:", err);
    return {
      sent: false,
      reason: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function sendBrevoSecurityAlertEmail(
  email: string,
  params: {
    action: "ENROLLED" | "REPLACED" | "DISCONNECTED";
    portal?: EmailPortalType;
    recipientName?: string;
    recipientEmail: string;
    sessionsRevoked?: boolean;
  },
) {
  const apiKey = process.env.BREVO_KEY || process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM || "noreply@gcec-a2a.example.org";

  if (!apiKey) {
    return { sent: false, reason: "BREVO_KEY not configured" };
  }

  const { subject, htmlContent, textContent } = buildMfaChangeEmailContent({
    ...params,
    recipientEmail: params.recipientEmail || email,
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
            ...(params.recipientName?.trim()
              ? { name: params.recipientName.trim() }
              : {}),
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
      signal: AbortSignal.timeout(8000),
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
  pendingSession: OtpRecord["pendingSession"];
}) {
  const now = Date.now();
  const email = params.email.trim().toLowerCase();
  const scopedPurpose = getScopedPurpose(
    params.pendingSession.portal,
    params.purpose,
  );

  const [existingRow, latestEmailRow] = await withRlsContext(
    { mode: "auth_system" },
    async (tx) => {
      const [[scoped], [anyPurpose]] = await Promise.all([
        tx
          .select()
          .from(otpTokens)
          .where(
            and(
              eq(otpTokens.email, email),
              eq(otpTokens.purpose, scopedPurpose),
            ),
          )
          .orderBy(desc(otpTokens.createdAt))
          .limit(1),
        tx
          .select()
          .from(otpTokens)
          .where(eq(otpTokens.email, email))
          .orderBy(desc(otpTokens.createdAt))
          .limit(1),
      ]);
      return [scoped, anyPurpose];
    },
  );

  const existingMeta = existingRow?.metadata as Partial<OtpMetadata> | undefined;
  const latestEmailMeta = latestEmailRow?.metadata as
    | Partial<OtpMetadata>
    | undefined;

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
    existingRow &&
      !existingRow.used &&
      !isExpiredLockout &&
      existingRow.expiresAt.getTime() > now,
  );

  // Universal cooldown applies to BOTH resend and fresh non-resend requests
  // across ALL purposes for the same email so attackers cannot spam a victim's inbox.
  const activeCooldownUntil = Math.max(
    existingMeta?.nextResendAt ?? 0,
    latestEmailMeta?.nextResendAt ?? 0,
  );
  if (activeCooldownUntil > now) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((activeCooldownUntil - now) / 1000),
    );
    return {
      ok: false as const,
      status: 429,
      error: `Please wait ${retryAfterSec}s before requesting another OTP.`,
      retryAfterSec,
      locked: false,
    };
  }

  if (params.isResend && (!hasActiveRow || !existingMeta?.pendingSession)) {
    return {
      ok: false as const,
      status: 400,
      error:
        "No active OTP session found. Please submit your email and password again.",
      retryAfterSec: 0,
      locked: false,
    };
  }

  // Persistent per-(email, portal, purpose) and global per-email send caps stored
  // in `auth_rate_limits` so consuming/expiring an `otp_tokens` row can never reset the counter.
  const sendLimit = await consumeRateLimit({
    key: `otp-send:${scopedPurpose}:${email}`,
    maxAttempts: MAX_RESEND_TRIES,
    windowSec: Math.floor(LOCKOUT_MS / 1000),
    lockoutSec: Math.floor(LOCKOUT_MS / 1000),
  });
  if (!sendLimit.allowed) {
    return {
      ok: false as const,
      status: 429,
      error: "Maximum 5 OTP requests reached. Please try again after 30 minutes.",
      retryAfterSec: sendLimit.retryAfterSec,
      locked: true,
    };
  }

  const emailLimit = await consumeRateLimit({
    key: `otp-email:${email}`,
    maxAttempts: 8,
    windowSec: Math.floor(LOCKOUT_MS / 1000),
    lockoutSec: Math.floor(LOCKOUT_MS / 1000),
  });
  if (!emailLimit.allowed) {
    return {
      ok: false as const,
      status: 429,
      error: "Too many OTP emails sent to this address. Please try again later.",
      retryAfterSec: emailLimit.retryAfterSec,
      locked: true,
    };
  }

  const nextResendCount = Math.min(MAX_RESEND_TRIES, Math.max(1, sendLimit.count));

  const otp = String(crypto.randomInt(100000, 1000000));
  const cooldownSec = getCooldownSeconds(nextResendCount);

  // Atomic per-email cooldown claim so parallel clicks can never dispatch
  // duplicate OTP emails during the cooldown window.
  const cooldownClaim = await consumeRateLimit({
    key: `otp-cooldown:${email}`,
    maxAttempts: 1,
    windowSec: cooldownSec,
    lockoutSec: cooldownSec,
  });
  if (!cooldownClaim.allowed) {
    return {
      ok: false as const,
      status: 429,
      error: `Please wait ${cooldownClaim.retryAfterSec}s before requesting another OTP.`,
      retryAfterSec: cooldownClaim.retryAfterSec,
      locked: false,
    };
  }

  const pendingSession: OtpRecord["pendingSession"] = {
    ...params.pendingSession,
    passwordHash:
      params.pendingSession.passwordHash ??
      existingMeta?.pendingSession?.passwordHash,
  };

  const metadata: OtpMetadata = {
    pendingSession,
    resendCount: nextResendCount,
    nextResendAt: now + cooldownSec * 1000,
    lockedUntil: null,
  };

  // Invalidate any prior unused OTP tokens and insert the new token inside auth_system context
  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx
      .update(otpTokens)
      .set({ used: true })
      .where(
        and(
          eq(otpTokens.email, email),
          eq(otpTokens.purpose, scopedPurpose),
          eq(otpTokens.used, false),
        ),
      );

    await tx.insert(otpTokens).values({
      email,
      otpHash: hashOtp(otp),
      purpose: scopedPurpose,
      attempts: 0,
      used: false,
      metadata,
      expiresAt: new Date(now + OTP_TTL_MS),
    });
  });

  const mailResult = await sendBrevoOtpEmail(email, otp, params.purpose, {
    portal: params.pendingSession.portal,
    recipientName: params.pendingSession.name,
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

  const verifyResult = await withRlsContext({ mode: "auth_system" }, async (tx) => {
    const [record] = await tx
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
      await tx
        .update(otpTokens)
        .set({ used: true })
        .where(eq(otpTokens.id, record.id));
      return {
        ok: false as const,
        error: "OTP has expired. Please request a new one.",
      };
    }

    // Atomic attempt reservation prevents parallel requests from exceeding MAX_VERIFY_ATTEMPTS.
    const [reserved] = await tx
      .update(otpTokens)
      .set({
        attempts: sql`${otpTokens.attempts} + 1`,
        used: sql`CASE WHEN ${otpTokens.attempts} + 1 >= ${MAX_VERIFY_ATTEMPTS} THEN true ELSE ${otpTokens.used} END`,
      })
      .where(
        and(
          eq(otpTokens.id, record.id),
          eq(otpTokens.used, false),
          lt(otpTokens.attempts, MAX_VERIFY_ATTEMPTS),
          gt(otpTokens.expiresAt, new Date(now)),
        ),
      )
      .returning();

    if (!reserved) {
      return {
        ok: false as const,
        error:
          "OTP expired, already used, or exceeded maximum attempts. Please request a new one.",
      };
    }

    const actualBuf = Buffer.from(hashOtp(params.otp.trim()), "hex");
    const expectedBuf = Buffer.from(reserved.otpHash, "hex");
    const matches =
      actualBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(actualBuf, expectedBuf);

    if (!matches) {
      return {
        ok: false as const,
        error:
          reserved.attempts >= MAX_VERIFY_ATTEMPTS
            ? "Too many invalid OTP attempts. Request a new OTP."
            : "Invalid OTP. Please check and try again.",
      };
    }

    // If this was attempt 1..4, atomically mark the token used so it cannot be replayed.
    // On attempt 5, the reservation above already set `used = true` exclusively for this caller.
    if (!reserved.used) {
      const [claimed] = await tx
        .update(otpTokens)
        .set({ used: true })
        .where(and(eq(otpTokens.id, reserved.id), eq(otpTokens.used, false)))
        .returning({ id: otpTokens.id });

      if (!claimed) {
        return {
          ok: false as const,
          error: "OTP has already been used. Please request a new one.",
        };
      }
    }

    const meta = reserved.metadata as Partial<OtpMetadata> | undefined;
    if (!meta?.pendingSession) {
      return {
        ok: false as const,
        error: "OTP session data is incomplete. Please try again.",
      };
    }

    return { ok: true as const, pendingSession: meta.pendingSession };
  });

  if (!verifyResult.ok) {
    return verifyResult;
  }

  await clearRateLimit(`otp-send:${scopedPurpose}:${email}`);

  return verifyResult;
}
