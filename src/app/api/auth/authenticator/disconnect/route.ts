import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db/rls";
import { users } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { decryptTotpSecret, verifyTotpCodeWithStep } from "@/lib/totp";
import { resolveSessionDbUser } from "@/lib/totp-user";
import { consumeRateLimit } from "@/lib/rate-limit";
import { claimTotpTimeStep } from "@/lib/totp-challenge";
import { revokeOtherUserSessions } from "@/lib/session-store";
import { sendBrevoSecurityAlertEmail } from "@/lib/otp";

const DisconnectSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter a valid 6-digit authenticator code."),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.portal === "A2A") {
    return NextResponse.json(
      {
        error:
          "Two-factor authentication is mandatory for A2A administrators and cannot be disabled. You may replace your authenticator device instead.",
      },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = DisconnectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Please enter a valid 6-digit authenticator code.",
      },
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

  if (!dbUser.totpEnabled || !dbUser.totpSecretEncrypted) {
    return NextResponse.json(
      { error: "Authenticator app is not currently connected." },
      { status: 400 },
    );
  }

  const disconnectLimit = await consumeRateLimit({
    key: `user:totp-disconnect:${dbUser.id}`,
    maxAttempts: 10,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!disconnectLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many attempts. Please try again later.",
        retryAfterSec: disconnectLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(disconnectLimit.retryAfterSec) },
      },
    );
  }

  const secret = decryptTotpSecret(dbUser.totpSecretEncrypted);
  if (!secret) {
    return NextResponse.json(
      { error: "Unable to verify authenticator secret. Please contact support." },
      { status: 500 },
    );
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

  const stepClaimed = await claimTotpTimeStep(dbUser.id, matchedStep);
  if (!stepClaimed) {
    return NextResponse.json(
      {
        error:
          "This authenticator code has already been used. Please wait for the next 6-digit code.",
      },
      { status: 400 },
    );
  }

  await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .update(users)
      .set({
        totpEnabled: false,
        totpSecretEncrypted: null,
        totpEnrolledAt: null,
        totpLastUsedStep: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, dbUser.id)),
  );

  await revokeOtherUserSessions(dbUser.id, session.sid);
  void sendBrevoSecurityAlertEmail(dbUser.email, {
    action: "DISCONNECTED",
    portal: session.portal,
    recipientName: dbUser.fullName,
    recipientEmail: dbUser.email,
    sessionsRevoked: true,
  }).catch(() => {});

  return NextResponse.json(
    { ok: true, connected: false, otherSessionsRevoked: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
