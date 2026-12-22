import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createCustomCaptchaChallenge,
  verifyCustomCaptchaAnswer,
} from "@/lib/custom-captcha";

const VerifyBodySchema = z.object({
  challengeToken: z.string().min(1),
  answer: z.string().trim().min(1, "Please enter the verification code.").max(12),
});

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get("action") || "login";
  const dark = req.nextUrl.searchParams.get("dark") === "1";

  const challenge = createCustomCaptchaChallenge({ action, dark });
  return NextResponse.json(challenge, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = VerifyBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Please enter the verification code.",
      },
      { status: 400 },
    );
  }

  const result = verifyCustomCaptchaAnswer({
    challengeToken: parsed.data.challengeToken,
    answer: parsed.data.answer,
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
