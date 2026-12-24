import { connection, NextResponse } from "next/server";
import { getTurnstileSiteKey } from "@/lib/turnstile";
import { isQuickLoginEnabled } from "@/lib/quick-login";

export async function GET() {
  await connection();
  const turnstileSiteKey = getTurnstileSiteKey() || null;
  const googleClientId = (
    process.env.GOOGLE_OAuth_KEY ||
    process.env.GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const googleClientSecret = (
    process.env.GOOGLE_Oauth_SECRET ||
    process.env.GOOGLE_CLIENT_SECRET ||
    ""
  ).trim();

  return NextResponse.json(
    {
      turnstileSiteKey,
      googleOAuthEnabled: Boolean(googleClientId && googleClientSecret),
      quickLoginEnabled: isQuickLoginEnabled(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
