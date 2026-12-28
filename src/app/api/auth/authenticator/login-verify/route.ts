import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db/rls";
import { totpLoginChallenges, users } from "@/db/schema";
import {
  SESSION_COOKIE_NAME,
  TOTP_LOGIN_COOKIE_NAME,
  signSessionToken,
  verifyTotpLoginToken,
} from "@/lib/demo-session";
import { decryptTotpSecret, verifyTotpCodeWithStep } from "@/lib/totp";
import {
  clearRateLimit,
  consumeRateLimit,
  getClientIp,
  isRateLimited,
} from "@/lib/rate-limit";
import { claimTotpTimeStep } from "@/lib/totp-challenge";
import { createDbSession } from "@/lib/session-store";

const MAX_TOTP_CHALLENGE_ATTEMPTS = 5;

const TotpLoginVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter a valid 6-digit authenticator code."),
});

function clearTotpCookie(res: NextResponse) {
  res.cookies.set(TOTP_LOGIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);
  const ipLimit = await consumeRateLimit({
    key: `ip:totp-login:${clientIp}`,
    maxAttempts: 20,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many authenticator attempts. Please try again later.",
        retryAfterSec: ipLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  const pendingCookie = req.cookies.get(TOTP_LOGIN_COOKIE_NAME)?.value;
  const payload = verifyTotpLoginToken(pendingCookie);

  if (!payload) {
    return NextResponse.json(
      {
        error:
          "Authenticator verification session expired. Please log in again.",
      },
      { status: 401 },
    );
  }

  const userFailKey = `user:totp-fail:${payload.dbUserId}`;
  const lockState = await isRateLimited(userFailKey);
  if (lockState.locked) {
    const res = NextResponse.json(
      {
        error:
          "Too many invalid authenticator attempts. Please try again later.",
        retryAfterSec: lockState.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(lockState.retryAfterSec) },
      },
    );
    clearTotpCookie(res);
    return res;
  }

  const body = await req.json().catch(() => null);
  const parsed = TotpLoginVerifySchema.safeParse(body);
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

  const [dbUser] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .select()
      .from(users)
      .where(and(eq(users.id, payload.dbUserId), eq(users.isActive, true)))
      .limit(1),
  );

  if (!dbUser || !dbUser.totpEnabled || !dbUser.totpSecretEncrypted) {
    return NextResponse.json(
      { error: "Authenticator is not configured for this active account." },
      { status: 403 },
    );
  }

  const now = new Date();
  // Atomically reserve one attempt on the server-side challenge row so concurrent
  // requests cannot bypass the 5-attempt limit or reuse a consumed cookie.
  const [challenge] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .update(totpLoginChallenges)
      .set({
        attempts: sql`${totpLoginChallenges.attempts} + 1`,
      })
      .where(
        and(
          eq(totpLoginChallenges.id, payload.jti),
          eq(totpLoginChallenges.userId, payload.dbUserId),
          isNull(totpLoginChallenges.consumedAt),
          lt(totpLoginChallenges.attempts, MAX_TOTP_CHALLENGE_ATTEMPTS),
          gt(totpLoginChallenges.expiresAt, now),
        ),
      )
      .returning(),
  );

  if (!challenge) {
    const res = NextResponse.json(
      {
        error:
          "Authenticator verification session expired or exceeded maximum attempts. Please log in again.",
      },
      { status: 401 },
    );
    clearTotpCookie(res);
    return res;
  }

  const secret = decryptTotpSecret(dbUser.totpSecretEncrypted);
  if (!secret) {
    return NextResponse.json(
      { error: "Unable to verify authenticator configuration." },
      { status: 500 },
    );
  }

  const matchedStep = verifyTotpCodeWithStep(secret, parsed.data.code, 1);
  if (matchedStep === null) {
    await consumeRateLimit({
      key: userFailKey,
      maxAttempts: 10,
      windowSec: 900,
      lockoutSec: 900,
    });

    if (challenge.attempts >= MAX_TOTP_CHALLENGE_ATTEMPTS) {
      await withRlsContext({ mode: "auth_system" }, (tx) =>
        tx
          .update(totpLoginChallenges)
          .set({ consumedAt: now })
          .where(eq(totpLoginChallenges.id, challenge.id)),
      );
      const res = NextResponse.json(
        {
          error:
            "Too many invalid authenticator attempts. Please log in again.",
        },
        { status: 401 },
      );
      clearTotpCookie(res);
      return res;
    }

    return NextResponse.json(
      {
        error:
          "Invalid 6-digit authenticator code. Please check your app and try again.",
      },
      { status: 400 },
    );
  }

  // Prevent replaying the same 30-second TOTP code within its acceptance window.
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

  // Atomically mark the pending login challenge consumed so the cookie is strictly single-use.
  const [consumed] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .update(totpLoginChallenges)
      .set({ consumedAt: now })
      .where(
        and(
          eq(totpLoginChallenges.id, payload.jti),
          isNull(totpLoginChallenges.consumedAt),
        ),
      )
      .returning({ id: totpLoginChallenges.id }),
  );

  if (!consumed) {
    const res = NextResponse.json(
      {
        error:
          "Authenticator verification session has already been used. Please log in again.",
      },
      { status: 401 },
    );
    clearTotpCookie(res);
    return res;
  }

  await clearRateLimit(userFailKey);

  const sid = await createDbSession({
    dbUserId: dbUser.id,
    portal: payload.portal,
    role: payload.role,
  });
  const sessionToken = signSessionToken({
    userId: `user-${dbUser.id}`,
    sid,
    name: dbUser.fullName,
    email: payload.email,
    portal: payload.portal,
    role: payload.role,
    organizationLabel: payload.organizationLabel,
  });

  const res = NextResponse.json(
    { ok: true, redirectTo: payload.redirectTo },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  clearTotpCookie(res);

  return res;
}

export async function DELETE(req: NextRequest) {
  const pendingCookie = req.cookies.get(TOTP_LOGIN_COOKIE_NAME)?.value;
  const payload = verifyTotpLoginToken(pendingCookie);
  if (payload?.jti) {
    await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .update(totpLoginChallenges)
        .set({ consumedAt: new Date() })
        .where(
          and(
            eq(totpLoginChallenges.id, payload.jti),
            isNull(totpLoginChallenges.consumedAt),
          ),
        ),
    );
  }

  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  clearTotpCookie(res);
  return res;
}
