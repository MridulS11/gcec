import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db/rls";
import {
  a2aStaffInvitations,
  a2aStaffMembers,
  users,
} from "@/db/schema";
import { requestOtp } from "@/lib/otp";
import { hashPassword, verifyPassword } from "@/lib/password";
import { validatePasswordStrength } from "@/lib/password-policy";
import {
  OTP_RESEND_COOKIE_NAME,
  signOtpResendToken,
  verifyOtpResendToken,
} from "@/lib/demo-session";
import { getTurnstileSiteKey, verifyTurnstileToken } from "@/lib/turnstile";
import {
  clearRateLimit,
  consumeRateLimit,
  getClientIp,
  isRateLimited,
} from "@/lib/rate-limit";

// Cached lazy dummy hash used to equalize async scrypt timing when an email doesn't exist.
let dummyPasswordHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword("dummy-timing-equalizer-password");
  }
  return dummyPasswordHashPromise;
}

const SendOtpSchema = z.object({
  email: z.string().email(),
  purpose: z.enum(["LOGIN", "SIGNUP", "RESET_PASSWORD"]),
  portal: z.enum(["STUDENT", "INSTITUTE", "A2A"]),
  password: z.string().min(1).optional(),
  name: z.string().trim().max(120).optional(),
  department: z.string().trim().max(80).optional(),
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
    key: `ip:otp-send:${clientIp}`,
    maxAttempts: 20,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many requests from this network. Please try again later.",
        retryAfterSec: ipLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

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

  // Bind OTP resends to the browser that initiated the original OTP request
  if (isResend) {
    const resendToken = verifyOtpResendToken(
      req.cookies.get(OTP_RESEND_COOKIE_NAME)?.value,
    );
    if (
      !resendToken ||
      resendToken.email !== email ||
      resendToken.portal !== portal ||
      resendToken.purpose !== purpose
    ) {
      return NextResponse.json(
        {
          error:
            "No active verification session in this browser. Please restart sign-in.",
        },
        { status: 400 },
      );
    }
  }

  // Cloudflare Turnstile / PoW CAPTCHA applies to all non-resend OTP requests
  if (!isResend && getTurnstileSiteKey()) {
    const expectedAction =
      purpose === "SIGNUP"
        ? "signup"
        : purpose === "RESET_PASSWORD"
          ? "reset_password"
          : "login";
    const captchaCheck = await verifyTurnstileToken({
      token: turnstileToken,
      remoteIp: clientIp,
      expectedAction,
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

  const [existingUser] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.userCategory, userCategory)))
      .limit(1),
  );

  let passwordHashForPending: string | undefined;

  if (purpose === "LOGIN") {
    // Combine IP+account hard limit with a soft per-account progressive delay
    // so distributed attackers cannot lock out a legitimate user's IP.
    const ipAcctKey = `login-fail:${portal}:${clientIp}:${email}`;
    const acctSoftKey = `acct-fail:${portal}:${email}`;
    const lockState = await isRateLimited(ipAcctKey);
    if (lockState.locked) {
      return NextResponse.json(
        {
          error: "Too many failed login attempts from this network. Please try again later.",
          retryAfterSec: lockState.retryAfterSec,
        },
        {
          status: 429,
          headers: { "Retry-After": String(lockState.retryAfterSec) },
        },
      );
    }

    if (!isResend) {
      // Always execute async scrypt verification to prevent timing-based email enumeration.
      const dummyHash = existingUser ? null : await getDummyPasswordHash();
      const passwordValid = await verifyPassword(
        password ?? "",
        existingUser ? existingUser.passwordHash : dummyHash!,
      );
      if (!existingUser || !existingUser.isActive || !password || !passwordValid) {
        const [ipAcctFail, acctFail] = await Promise.all([
          consumeRateLimit({
            key: ipAcctKey,
            maxAttempts: 5,
            windowSec: 900,
            lockoutSec: 900,
          }),
          consumeRateLimit({
            key: acctSoftKey,
            maxAttempts: 50,
            windowSec: 900,
            lockoutSec: 300,
          }),
        ]);
        const delayMs = Math.min(2500, Math.max(0, acctFail.count - 2) * 400);
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        if (!ipAcctFail.allowed) {
          return NextResponse.json(
            {
              error: "Too many failed login attempts from this network. Please try again later.",
              retryAfterSec: ipAcctFail.retryAfterSec,
            },
            {
              status: 429,
              headers: { "Retry-After": String(ipAcctFail.retryAfterSec) },
            },
          );
        }
        return NextResponse.json(
          { error: "Invalid email or password." },
          { status: 401 },
        );
      }
      await Promise.all([
        clearRateLimit(ipAcctKey),
        clearRateLimit(acctSoftKey),
      ]);
    }
  } else if (purpose === "RESET_PASSWORD") {
    if (!existingUser || !existingUser.isActive) {
      // Mirror rate-limit behavior and return generic success to avoid account enumeration.
      const resetLimit = await consumeRateLimit({
        key: `otp-send:${portal}:RESET_PASSWORD:${email}`,
        maxAttempts: 5,
        windowSec: 1800,
        lockoutSec: 1800,
      });
      if (!resetLimit.allowed) {
        return NextResponse.json(
          {
            error: "Maximum 5 OTP requests reached. Please try again after 30 minutes.",
            retryAfterSec: resetLimit.retryAfterSec,
            locked: true,
          },
          {
            status: 429,
            headers: { "Retry-After": String(resetLimit.retryAfterSec) },
          },
        );
      }
      return NextResponse.json({
        ok: true,
        cooldownSec: 60,
        triesUsed: 1,
        maxTries: 5,
        expiresInSec: 300,
        emailSent: true,
      });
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
      passwordHashForPending = await hashPassword(password!);
    }
  }

  // Always assign fixed non-privileged portal role defaults. Actual A2A/Institute
  // roles and permissions are resolved strictly from DB records, never client input.
  const role =
    portal === "STUDENT"
      ? "APPLICANT"
      : portal === "INSTITUTE"
        ? "INSTITUTE_STAFF"
        : "A2A_STAFF";

  const safeDepartment = (department ?? "").trim().slice(0, 80);
  const organizationLabel = (
    portal === "STUDENT"
      ? "Student Portal"
      : portal === "INSTITUTE"
        ? `Institute (${safeDepartment || "General"})`
        : `A2A Admin (${safeDepartment || "HQ"})`
  ).slice(0, 120);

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
    console.error("OTP email delivery failed:", result.mailNote);
    return NextResponse.json(
      {
        error:
          "Unable to send verification email right now. Please try again later.",
      },
      { status: 502 },
    );
  }

  const res = NextResponse.json({
    ok: true,
    cooldownSec: result.cooldownSec,
    triesUsed: result.triesUsed,
    maxTries: result.maxTries,
    expiresInSec: result.expiresInSec,
    emailSent: result.emailSent,
  });
  res.cookies.set(
    OTP_RESEND_COOKIE_NAME,
    signOtpResendToken({ email, portal, purpose }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    },
  );
  return res;
}
