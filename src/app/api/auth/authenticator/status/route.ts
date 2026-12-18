import { NextResponse } from "next/server";
import { lt } from "drizzle-orm";
import { db } from "@/db";
import { totpSetupChallenges } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { resolveSessionDbUser } from "@/lib/totp-user";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Purge any expired temporary authenticator setup secrets
  await db
    .delete(totpSetupChallenges)
    .where(lt(totpSetupChallenges.expiresAt, new Date()));

  const dbUser = await resolveSessionDbUser(session);
  const connected = Boolean(
    dbUser?.totpEnabled && dbUser?.totpSecretEncrypted,
  );

  return NextResponse.json(
    {
      connected,
      enrolledAt: connected ? (dbUser?.totpEnrolledAt ?? null) : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
