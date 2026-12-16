import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyOtp } from "@/lib/otp";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/demo-session";

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  purpose: z.enum(["LOGIN", "SIGNUP"]),
  otp: z.string().min(6).max(6),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = VerifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid 6-digit OTP." }, { status: 400 });
  }

  const result = verifyOtp(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const { pendingSession } = result;
  const redirectTo =
    pendingSession.portal === "STUDENT"
      ? "/student"
      : pendingSession.portal === "INSTITUTE"
        ? "/institute"
        : "/a2a";

  const token = signSessionToken({
    userId: `user-${Buffer.from(parsed.data.email).toString("hex").slice(0, 12)}`,
    name: pendingSession.name,
    email: parsed.data.email.trim().toLowerCase(),
    portal: pendingSession.portal,
    role: pendingSession.role,
    organizationLabel: pendingSession.organizationLabel,
  });

  const res = NextResponse.json({ ok: true, redirectTo });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return res;
}
