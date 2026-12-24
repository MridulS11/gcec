import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createCustomCaptchaChallenge,
  verifyCustomCaptchaSolution,
} from "@/lib/custom-captcha";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";

const VerifySolutionSchema = z.object({
  challengeToken: z.string().min(1),
  solution: z.string().min(1).max(32),
});

export async function GET(req: NextRequest) {
  const clientIp = getClientIp(req);
  const ipLimit = await consumeRateLimit({
    key: `ip:captcha:${clientIp}`,
    maxAttempts: 60,
    windowSec: 300,
    lockoutSec: 300,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many verification requests. Please try again shortly.",
        retryAfterSec: ipLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  const action = req.nextUrl.searchParams.get("action") || "login";
  const challenge = createCustomCaptchaChallenge({ action });
  return NextResponse.json(challenge, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);
  const ipLimit = await consumeRateLimit({
    key: `ip:captcha-verify:${clientIp}`,
    maxAttempts: 60,
    windowSec: 300,
    lockoutSec: 300,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many verification attempts. Please try again shortly.",
        retryAfterSec: ipLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = VerifySolutionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid verification payload." },
      { status: 400 },
    );
  }

  const result = verifyCustomCaptchaSolution({
    challengeToken: parsed.data.challengeToken,
    solution: parsed.data.solution,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, verifiedToken: result.verifiedToken },
    { headers: { "Cache-Control": "no-store" } },
  );
}
