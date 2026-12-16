import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requestOtp } from "@/lib/otp";

const SendOtpSchema = z.object({
  email: z.string().email(),
  purpose: z.enum(["LOGIN", "SIGNUP"]),
  portal: z.enum(["STUDENT", "INSTITUTE", "A2A"]),
  name: z.string().optional(),
  department: z.string().optional(),
  isResend: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = SendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid OTP request payload" }, { status: 400 });
  }

  const { email, purpose, portal, name, department, isResend } = parsed.data;

  const role =
    portal === "STUDENT"
      ? "APPLICANT"
      : portal === "INSTITUTE"
        ? department || "INSTITUTE_STAFF"
        : department || "A2A_STAFF";

  const organizationLabel =
    portal === "STUDENT"
      ? "Student Portal"
      : portal === "INSTITUTE"
        ? `Institute (${department || "General"})`
        : `A2A Admin (${department || "HQ"})`;

  const result = await requestOtp({
    email,
    purpose,
    isResend,
    pendingSession: {
      name: name?.trim() || email.split("@")[0],
      portal,
      role,
      organizationLabel,
    },
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        retryAfterSec: result.retryAfterSec,
        locked: result.locked,
      },
      { status: result.status },
    );
  }

  if (!result.emailSent) {
    return NextResponse.json(
      {
        error: `Email delivery failed. ${result.mailNote || "Check BREVO_KEY and EMAIL_FROM."}`,
      },
      { status: 502 },
    );
  }

  return NextResponse.json({
    ok: true,
    cooldownSec: result.cooldownSec,
    triesUsed: result.triesUsed,
    maxTries: result.maxTries,
    expiresInSec: result.expiresInSec,
    emailSent: result.emailSent,
  });
}
