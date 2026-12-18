import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  a2aStaffInvitations,
  a2aStaffMembers,
  users,
} from "@/db/schema";
import { requestOtp } from "@/lib/otp";
import { hashPassword, verifyPassword } from "@/lib/password";
import { validatePasswordStrength } from "@/lib/password-policy";
import { verifyTurnstileToken } from "@/lib/turnstile";

const SendOtpSchema = z.object({
  email: z.string().email(),
  purpose: z.enum(["LOGIN", "SIGNUP", "RESET_PASSWORD"]),
  portal: z.enum(["STUDENT", "INSTITUTE", "A2A"]),
  password: z.string().min(1).optional(),
  name: z.string().optional(),
  department: z.string().optional(),
  isResend: z.boolean().optional(),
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

const PORTAL_LABEL: Record<"STUDENT" | "INSTITUTE" | "A2A", string> = {
  STUDENT: "Student",
  INSTITUTE: "Institute Management",
  A2A: "A2A Admin",
};

async function hasA2AInviteOrMembership(email: string): Promise<boolean> {
  const [staff] = await db
    .select({ id: a2aStaffMembers.id })
    .from(a2aStaffMembers)
    .where(eq(a2aStaffMembers.email, email))
    .limit(1);

  if (staff) return true;

  const [invite] = await db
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
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = SendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid OTP request payload" },
      { status: 400 },
    );
  }

  const { purpose, portal, password, name, department, isResend, turnstileToken } =
    parsed.data;
  const email = parsed.data.email.trim().toLowerCase();
  const userCategory = PORTAL_TO_CATEGORY[portal];
  const portalLabel = PORTAL_LABEL[portal];

  // Cloudflare Turnstile bot protection applies strictly to new signups
  if (purpose === "SIGNUP" && !isResend) {
    const remoteIp =
      req.headers.get("cf-connecting-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      null;
    const captchaCheck = await verifyTurnstileToken({
      token: turnstileToken,
      remoteIp,
      expectedAction: "signup",
    });
    if (!captchaCheck.ok) {
      return NextResponse.json(
        { error: captchaCheck.error },
        { status: 403 },
      );
    }
  }

  // A2A portal is strictly invite-only for every login and signup
  if (portal === "A2A") {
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

  const [existingUser] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), eq(users.userCategory, userCategory)))
    .limit(1);

  let passwordHashForPending: string | undefined;

  if (purpose === "LOGIN") {
    if (!existingUser) {
      return NextResponse.json(
        {
          error: `No ${portalLabel} account found for this email. Please sign up for the ${portalLabel} portal first.`,
        },
        { status: 404 },
      );
    }
    if (!existingUser.isActive) {
      return NextResponse.json(
        { error: "This account is deactivated." },
        { status: 403 },
      );
    }
    if (!isResend) {
      if (!password || !verifyPassword(password, existingUser.passwordHash)) {
        return NextResponse.json(
          { error: "Invalid email or password." },
          { status: 401 },
        );
      }
    }
  } else if (purpose === "RESET_PASSWORD") {
    if (!existingUser) {
      return NextResponse.json(
        {
          error: `No ${portalLabel} account found for this email. Please sign up for the ${portalLabel} portal first.`,
        },
        { status: 404 },
      );
    }
    if (!existingUser.isActive) {
      return NextResponse.json(
        { error: "This account is deactivated." },
        { status: 403 },
      );
    }
    if (!isResend) {
      const strength = validatePasswordStrength(password ?? "");
      if (!strength.valid) {
        return NextResponse.json(
          { error: strength.error || "Password does not meet complexity requirements." },
          { status: 400 },
        );
      }
      passwordHashForPending = hashPassword(password!);
    }
  } else {
    if (existingUser) {
      return NextResponse.json(
        {
          error: `An account with this email already exists for the ${portalLabel} portal. Please log in instead.`,
        },
        { status: 409 },
      );
    }
    if (!isResend) {
      const strength = validatePasswordStrength(password ?? "");
      if (!strength.valid) {
        return NextResponse.json(
          { error: strength.error || "Password does not meet complexity requirements." },
          { status: 400 },
        );
      }
      passwordHashForPending = hashPassword(password!);
    }
  }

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
      name:
        existingUser?.fullName || name?.trim() || email.split("@")[0] || "User",
      portal,
      role,
      organizationLabel,
      passwordHash: passwordHashForPending,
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
