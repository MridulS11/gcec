import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  SESSION_COOKIE_NAME,
  TOTP_LOGIN_COOKIE_NAME,
  signSessionToken,
  verifyTotpLoginToken,
} from "@/lib/demo-session";
import { decryptTotpSecret, verifyTotpCode } from "@/lib/totp";

const TotpLoginVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter a valid 6-digit authenticator code."),
});

export async function POST(req: NextRequest) {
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

  const [dbUser] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, payload.dbUserId), eq(users.isActive, true)))
    .limit(1);

  if (!dbUser || !dbUser.totpEnabled || !dbUser.totpSecretEncrypted) {
    return NextResponse.json(
      { error: "Authenticator is not configured for this active account." },
      { status: 403 },
    );
  }

  const secret = decryptTotpSecret(dbUser.totpSecretEncrypted);
  if (!secret) {
    return NextResponse.json(
      { error: "Unable to verify authenticator configuration." },
      { status: 500 },
    );
  }

  const valid = verifyTotpCode(secret, parsed.data.code, 1);
  if (!valid) {
    return NextResponse.json(
      {
        error:
          "Invalid 6-digit authenticator code. Please check your app and try again.",
      },
      { status: 400 },
    );
  }

  const sessionToken = signSessionToken({
    userId: `user-${dbUser.id}`,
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
  res.cookies.set(TOTP_LOGIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return res;
}

export async function DELETE() {
  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(TOTP_LOGIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
