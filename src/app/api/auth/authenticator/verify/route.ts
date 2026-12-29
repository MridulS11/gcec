import { NextRequest, NextResponse } from "next/server";
import { desc, eq, lt } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db/rls";
import { totpSetupChallenges, users } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  verifyTotpCodeWithStep,
} from "@/lib/totp";
import { resolveSessionDbUser } from "@/lib/totp-user";
import { consumeRateLimit } from "@/lib/rate-limit";
import { verifyPassword } from "@/lib/password";
import { claimTotpTimeStep } from "@/lib/totp-challenge";
import { revokeOtherUserSessions } from "@/lib/session-store";
import { sendBrevoSecurityAlertEmail } from "@/lib/otp";
import { formatZodError } from "@/lib/form-errors";

const VerifyTotpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter a valid 6-digit authenticator code."),
  currentCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter a valid 6-digit current authenticator code.")
    .optional(),
  currentPassword: z.string().min(1).max(200).optional(),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = VerifyTotpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Please enter a valid 6-digit authenticator code."),
      { status: 400 },
    );
  }

  const dbUser = await resolveSessionDbUser(session);
  if (!dbUser || !dbUser.isActive) {
    return NextResponse.json(
      { error: "Account not found or inactive." },
      { status: 403 },
    );
  }

  const enrollLimit = await consumeRateLimit({
    key: `user:totp-enroll:${dbUser.id}`,
    maxAttempts: 10,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!enrollLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many verification attempts. Please try again later.",
        retryAfterSec: enrollLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(enrollLimit.retryAfterSec) },
      },
    );
  }

  const now = new Date();
  // Purge expired setup challenges and fetch the latest challenge under auth_system
  const challenge = await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx
      .delete(totpSetupChallenges)
      .where(lt(totpSetupChallenges.expiresAt, now));

    const [row] = await tx
      .select()
      .from(totpSetupChallenges)
      .where(eq(totpSetupChallenges.userId, dbUser.id))
      .orderBy(desc(totpSetupChallenges.id))
      .limit(1);
    return row ?? null;
  });

  if (!challenge || challenge.expiresAt <= now) {
    await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .delete(totpSetupChallenges)
        .where(eq(totpSetupChallenges.userId, dbUser.id)),
    );
    return NextResponse.json(
      {
        error:
          "Authenticator setup expired or not found. Please generate a new QR code.",
      },
      { status: 400 },
    );
  }

  const secret = decryptTotpSecret(challenge.secretEncrypted);
  if (!secret) {
    await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .delete(totpSetupChallenges)
        .where(eq(totpSetupChallenges.userId, dbUser.id)),
    );
    return NextResponse.json(
      {
        error:
          "Authenticator setup secret could not be read. Please generate a new QR code.",
      },
      { status: 400 },
    );
  }

  const isReplacing = Boolean(
    dbUser.totpEnabled && dbUser.totpSecretEncrypted,
  );
  if (isReplacing) {
    const hasCurrentCode = Boolean(parsed.data.currentCode);
    const hasCurrentPassword = Boolean(parsed.data.currentPassword);
    if (!hasCurrentCode && !hasCurrentPassword) {
      return NextResponse.json(
        {
          error:
            "To replace your existing authenticator, enter your current 6-digit authenticator code or account password.",
        },
        { status: 400 },
      );
    }

    if (hasCurrentCode && parsed.data.currentCode) {
      const existingSecret = decryptTotpSecret(dbUser.totpSecretEncrypted!);
      const currentMatchedStep = existingSecret
        ? verifyTotpCodeWithStep(existingSecret, parsed.data.currentCode, 1)
        : null;
      if (currentMatchedStep === null) {
        return NextResponse.json(
          {
            error:
              "Current 6-digit authenticator code is invalid. Please try again.",
          },
          { status: 403 },
        );
      }
      const claimed = await claimTotpTimeStep(dbUser.id, currentMatchedStep);
      if (!claimed) {
        return NextResponse.json(
          {
            error:
              "This current authenticator code has already been used. Please wait for the next 6-digit code.",
          },
          { status: 403 },
        );
      }
    } else if (parsed.data.currentPassword) {
      const passwordOk = await verifyPassword(
        parsed.data.currentPassword,
        dbUser.passwordHash,
      );
      if (!passwordOk) {
        return NextResponse.json(
          { error: "Current account password is incorrect." },
          { status: 403 },
        );
      }
    }
  }

  const matchedStep = verifyTotpCodeWithStep(secret, parsed.data.code, 1);
  if (matchedStep === null) {
    return NextResponse.json(
      {
        error:
          "Invalid 6-digit authenticator code. Please check your app and try again.",
      },
      { status: 400 },
    );
  }

  // Persist user's encrypted TOTP secret and immediately delete the temporary setup challenge
  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx
      .update(users)
      .set({
        totpSecretEncrypted: encryptTotpSecret(secret),
        totpEnabled: true,
        totpEnrolledAt: now,
        totpLastUsedStep: matchedStep,
        updatedAt: now,
      })
      .where(eq(users.id, dbUser.id));

    await tx
      .delete(totpSetupChallenges)
      .where(eq(totpSetupChallenges.userId, dbUser.id));
  });

  await revokeOtherUserSessions(dbUser.id, session.sid);
  void sendBrevoSecurityAlertEmail(dbUser.email, {
    action: isReplacing ? "REPLACED" : "ENROLLED",
    portal: session.portal,
    recipientName: dbUser.fullName,
    recipientEmail: dbUser.email,
    sessionsRevoked: true,
  }).catch(() => {});

  return NextResponse.json(
    {
      ok: true,
      connected: true,
      replaced: isReplacing,
      otherSessionsRevoked: true,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
