import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db/rls";
import {
  a2aStaffInvitations,
  a2aStaffMembers,
  users,
} from "@/db/schema";
import { verifyOtp } from "@/lib/otp";
import { getTurnstileSiteKey, verifyTurnstileToken } from "@/lib/turnstile";
import { clearRateLimit, consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { createTotpLoginChallenge } from "@/lib/totp-challenge";
import { createDbSession } from "@/lib/session-store";
import {
  OTP_RESEND_COOKIE_NAME,
  PASSWORD_RESET_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  TOTP_LOGIN_COOKIE_NAME,
  signPasswordResetToken,
  signSessionToken,
  signTotpLoginToken,
} from "@/lib/demo-session";

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  purpose: z.enum(["LOGIN", "SIGNUP", "RESET_PASSWORD"]),
  portal: z.enum(["STUDENT", "INSTITUTE", "A2A"]),
  otp: z.string().min(6).max(6),
  turnstileToken: z.string().optional(),
});

const PORTAL_TO_CATEGORY: Record<
  "STUDENT" | "INSTITUTE" | "A2A",
  "APPLICANT" | "INSTITUTE_STAFF" | "A2A_STAFF"
> = {
  STUDENT: "APPLICANT",
  INSTITUTE: "INSTITUTE_STAFF",
  A2A: "A2A_STAFF",
};

async function hasA2AInviteOrMembership(email: string): Promise<boolean> {
  return withRlsContext({ mode: "auth_system" }, async (tx) => {
    const [staff] = await tx
      .select({ id: a2aStaffMembers.id })
      .from(a2aStaffMembers)
      .where(eq(a2aStaffMembers.email, email))
      .limit(1);

    if (staff) return true;

    const [invite] = await tx
      .select({ id: a2aStaffInvitations.id })
      .from(a2aStaffInvitations)
      .where(
        and(
          eq(a2aStaffInvitations.invitedEmail, email),
          inArray(a2aStaffInvitations.status, ["PENDING", "ACCEPTED"]),
        ),
      )
      .limit(1);

    return Boolean(invite);
  });
}

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);
  const ipLimit = await consumeRateLimit({
    key: `ip:otp-verify:${clientIp}`,
    maxAttempts: 25,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many verification attempts. Please try again later.",
        retryAfterSec: ipLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = VerifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid 6-digit OTP." },
      { status: 400 },
    );
  }

  const email = parsed.data.email.trim().toLowerCase();
  const emailLimitKey = `email:otp-verify:${parsed.data.portal}:${parsed.data.purpose}:${email}`;
  const emailLimit = await consumeRateLimit({
    key: emailLimitKey,
    maxAttempts: 15,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!emailLimit.allowed) {
    return NextResponse.json(
      {
        error:
          "Too many verification attempts for this email. Please try again later.",
        retryAfterSec: emailLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailLimit.retryAfterSec) },
      },
    );
  }

  if (
    (parsed.data.purpose === "LOGIN" || parsed.data.purpose === "SIGNUP") &&
    getTurnstileSiteKey()
  ) {
    const captchaCheck = await verifyTurnstileToken({
      token: parsed.data.turnstileToken,
      remoteIp: clientIp === "unknown" ? null : clientIp,
      expectedAction:
        parsed.data.purpose === "SIGNUP" ? "signup_otp" : "login_otp",
    });
    if (!captchaCheck.ok) {
      return NextResponse.json(
        { error: captchaCheck.error },
        { status: 403 },
      );
    }
  }

  const result = await verifyOtp({
    email,
    purpose: parsed.data.purpose,
    portal: parsed.data.portal,
    otp: parsed.data.otp,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  await clearRateLimit(emailLimitKey);

  const { pendingSession } = result;
  const userCategory = PORTAL_TO_CATEGORY[pendingSession.portal];

  if (pendingSession.portal === "A2A") {
    const allowed = await hasA2AInviteOrMembership(email);
    if (!allowed) {
      return NextResponse.json(
        {
          error:
            "A2A Portal is invite-only. You need an official A2A staff invitation to access this portal.",
        },
        { status: 403 },
      );
    }
  }

  const redirectTo =
    pendingSession.portal === "STUDENT"
      ? "/student"
      : pendingSession.portal === "INSTITUTE"
        ? "/institute"
        : "/a2a";

  if (parsed.data.purpose === "RESET_PASSWORD") {
    const [existingUser] = await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.email, email),
            eq(users.userCategory, userCategory),
            eq(users.isActive, true),
          ),
        )
        .limit(1),
    );

    if (!existingUser) {
      return NextResponse.json(
        { error: "Account not found or inactive for this portal." },
        { status: 403 },
      );
    }

    const resetToken = signPasswordResetToken({
      email,
      portal: pendingSession.portal,
      userCategory,
    });

    const res = NextResponse.json(
      { ok: true, resetVerified: true },
      { headers: { "Cache-Control": "no-store" } },
    );
    res.cookies.set(PASSWORD_RESET_COOKIE_NAME, resetToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 10,
    });
    return res;
  }

  let dbUser: typeof users.$inferSelect | undefined;

  if (parsed.data.purpose === "SIGNUP") {
    const signupRes = await withRlsContext({ mode: "auth_system" }, async (tx) => {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, email), eq(users.userCategory, userCategory)))
        .limit(1);

      if (existing) {
        return { status: "EXISTS" as const };
      }

      if (!pendingSession.passwordHash) {
        return { status: "NO_PASSWORD" as const };
      }

      const [inserted] = await tx
        .insert(users)
        .values({
          email,
          passwordHash: pendingSession.passwordHash,
          fullName: pendingSession.name,
          userCategory,
          isEmailVerified: true,
          isActive: true,
        })
        .returning();

      return { status: "CREATED" as const, user: inserted };
    });

    if (signupRes.status === "EXISTS") {
      return NextResponse.json(
        {
          error:
            "An account with this email already exists for this portal. Please log in instead.",
        },
        { status: 409 },
      );
    }

    if (signupRes.status === "NO_PASSWORD") {
      return NextResponse.json(
        { error: "Signup session expired. Please sign up again." },
        { status: 400 },
      );
    }

    dbUser = signupRes.user;
  } else {
    const [existing] = await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .select()
        .from(users)
        .where(and(eq(users.email, email), eq(users.userCategory, userCategory)))
        .limit(1),
    );

    if (!existing || !existing.isActive) {
      return NextResponse.json(
        {
          error:
            "Account not found or inactive for this portal. Please sign up first.",
        },
        { status: 403 },
      );
    }
    dbUser = existing;
  }

  if (
    parsed.data.purpose === "LOGIN" &&
    dbUser.totpEnabled &&
    dbUser.totpSecretEncrypted
  ) {
    const jti = await createTotpLoginChallenge(dbUser.id);
    const totpLoginToken = signTotpLoginToken({
      jti,
      dbUserId: dbUser.id,
      name: dbUser.fullName,
      email,
      portal: pendingSession.portal,
      role: pendingSession.role,
      organizationLabel: pendingSession.organizationLabel,
      redirectTo,
    });

    const res = NextResponse.json(
      { ok: true, requiresAuthenticator: true, email },
      { headers: { "Cache-Control": "no-store" } },
    );
    res.cookies.set(TOTP_LOGIN_COOKIE_NAME, totpLoginToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 5,
    });
    return res;
  }

  const sid = await createDbSession({
    dbUserId: dbUser.id,
    portal: pendingSession.portal,
    role: pendingSession.role,
  });
  const token = signSessionToken({
    userId: `user-${dbUser.id}`,
    sid,
    name: dbUser.fullName,
    email,
    portal: pendingSession.portal,
    role: pendingSession.role,
    organizationLabel: pendingSession.organizationLabel,
  });

  const res = NextResponse.json(
    {
      ok: true,
      redirectTo,
      promptAuthenticator:
        parsed.data.purpose === "SIGNUP" || pendingSession.portal === "A2A",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(OTP_RESEND_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return res;
}
