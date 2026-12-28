import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db/rls";
import { users } from "@/db/schema";
import {
  PASSWORD_RESET_COOKIE_NAME,
  verifyPasswordResetToken,
} from "@/lib/demo-session";
import { hashPassword } from "@/lib/password";
import { validatePasswordStrength } from "@/lib/password-policy";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { revokeAllUserSessions } from "@/lib/session-store";

const ResetPasswordSchema = z.object({
  newPassword: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);
  const ipLimit = await consumeRateLimit({
    key: `ip:reset-pw:${clientIp}`,
    maxAttempts: 10,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many password reset attempts. Please try again later.",
        retryAfterSec: ipLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  const resetCookie = req.cookies.get(PASSWORD_RESET_COOKIE_NAME)?.value;
  const resetPayload = verifyPasswordResetToken(resetCookie);

  if (!resetPayload) {
    return NextResponse.json(
      { error: "Password reset session expired or invalid. Please verify OTP again." },
      { status: 401 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = ResetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a valid new password." },
      { status: 400 },
    );
  }

  const strength = validatePasswordStrength(parsed.data.newPassword);
  if (!strength.valid) {
    return NextResponse.json(
      {
        error:
          strength.error || "Password does not meet complexity requirements.",
      },
      { status: 400 },
    );
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);
  const [updatedUser] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .update(users)
      .set({
        passwordHash,
        isEmailVerified: true,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(users.email, resetPayload.email),
          eq(users.userCategory, resetPayload.userCategory),
          eq(users.isActive, true),
        ),
      )
      .returning({ id: users.id }),
  );

  if (!updatedUser) {
    return NextResponse.json(
      { error: "Account not found or inactive for this portal." },
      { status: 403 },
    );
  }

  // Immediately revoke all existing sessions after a password reset.
  await revokeAllUserSessions(updatedUser.id);

  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(PASSWORD_RESET_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return res;
}
