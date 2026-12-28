import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/password";
import {
  SESSION_COOKIE_NAME,
  TOTP_LOGIN_COOKIE_NAME,
  signSessionToken,
  signTotpLoginToken,
} from "@/lib/demo-session";
import { createTotpLoginChallenge } from "@/lib/totp-challenge";
import { createDbSession } from "@/lib/session-store";

const OAUTH_STATE_COOKIE = "gcec_google_oauth_state";

function redirectWithError(origin: string, code: string) {
  const res = NextResponse.redirect(
    new URL(`/login?error=${encodeURIComponent(code)}`, origin),
  );
  res.cookies.set(OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const oauthErr = req.nextUrl.searchParams.get("error");
  if (oauthErr) {
    return redirectWithError(origin, "google_access_denied");
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const expectedState = req.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState) {
    return redirectWithError(origin, "google_invalid_state");
  }

  const stateBuf = Buffer.from(state);
  const expectedBuf = Buffer.from(expectedState);
  if (
    stateBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(stateBuf, expectedBuf)
  ) {
    return redirectWithError(origin, "google_invalid_state");
  }

  const clientId = (
    process.env.GOOGLE_OAuth_KEY ||
    process.env.GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    process.env.GOOGLE_Oauth_SECRET ||
    process.env.GOOGLE_CLIENT_SECRET ||
    ""
  ).trim();

  if (!clientId || !clientSecret) {
    return redirectWithError(origin, "google_not_configured");
  }

  const redirectUri = `${origin}/api/auth/google/callback`;

  let accessToken: string;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return redirectWithError(origin, "google_token_exchange_failed");
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return redirectWithError(origin, "google_token_exchange_failed");
    }
    accessToken = tokenJson.access_token;
  } catch {
    return redirectWithError(origin, "google_token_exchange_failed");
  }

  let email: string;
  let fullName: string;
  try {
    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!userRes.ok) {
      return redirectWithError(origin, "google_userinfo_failed");
    }

    const userInfo = (await userRes.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!userInfo.email || userInfo.email_verified !== true) {
      return redirectWithError(origin, "google_email_unverified");
    }

    email = userInfo.email.trim().toLowerCase();
    fullName =
      userInfo.name?.trim() || email.split("@")[0] || "Student";
  } catch {
    return redirectWithError(origin, "google_userinfo_failed");
  }

  const userResult = await withRlsContext({ mode: "auth_system" }, async (tx) => {
    const [existing] = await tx
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.userCategory, "APPLICANT")))
      .limit(1);

    if (existing) {
      if (!existing.isActive) {
        return { deactivated: true as const };
      }
      if (!existing.isEmailVerified) {
        const [updated] = await tx
          .update(users)
          .set({ isEmailVerified: true, updatedAt: new Date() })
          .where(eq(users.id, existing.id))
          .returning();
        return {
          deactivated: false as const,
          user: updated ?? existing,
          isNewUser: false,
        };
      }
      return { deactivated: false as const, user: existing, isNewUser: false };
    }

    const randomPassword = crypto.randomBytes(32).toString("hex");
    const [created] = await tx
      .insert(users)
      .values({
        email,
        passwordHash: await hashPassword(randomPassword),
        fullName,
        userCategory: "APPLICANT",
        isEmailVerified: true,
        isActive: true,
      })
      .returning();
    return { deactivated: false as const, user: created, isNewUser: true };
  });

  if (userResult.deactivated) {
    return redirectWithError(origin, "account_deactivated");
  }
  const dbUser: typeof users.$inferSelect | undefined = userResult.user;
  const isNewUser = userResult.isNewUser;

  if (!dbUser) {
    return redirectWithError(origin, "google_login_failed");
  }

  if (dbUser.totpEnabled && dbUser.totpSecretEncrypted) {
    const jti = await createTotpLoginChallenge(dbUser.id);
    const totpLoginToken = signTotpLoginToken({
      jti,
      dbUserId: dbUser.id,
      name: dbUser.fullName,
      email,
      portal: "STUDENT",
      role: "APPLICANT",
      organizationLabel: "Student Portal",
      redirectTo: "/student",
    });

    const mfaRes = NextResponse.redirect(
      new URL(`/login?mfa=totp&email=${encodeURIComponent(email)}`, origin),
    );
    mfaRes.cookies.set(OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    mfaRes.cookies.set(TOTP_LOGIN_COOKIE_NAME, totpLoginToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 5,
    });
    return mfaRes;
  }

  const sid = await createDbSession({
    dbUserId: dbUser.id,
    portal: "STUDENT",
    role: "APPLICANT",
  });
  const sessionToken = signSessionToken({
    userId: `user-${dbUser.id}`,
    sid,
    name: dbUser.fullName,
    email,
    portal: "STUDENT",
    role: "APPLICANT",
    organizationLabel: "Student Portal",
  });

  const destination = isNewUser ? "/student?onboardAuth=1" : "/student";
  const res = NextResponse.redirect(new URL(destination, origin));
  res.cookies.set(OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return res;
}
