import { NextResponse } from "next/server";
import { eq, lt } from "drizzle-orm";
import QRCode from "qrcode";
import { withRlsContext } from "@/db/rls";
import { totpSetupChallenges } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  buildOtpAuthUri,
  encryptTotpSecret,
  generateBase32Secret,
} from "@/lib/totp";
import { resolveSessionDbUser } from "@/lib/totp-user";

const CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function POST() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUser = await resolveSessionDbUser(session, {
    createIfDemoMissing: true,
  });
  if (!dbUser || !dbUser.isActive) {
    return NextResponse.json(
      { error: "Account not found or inactive." },
      { status: 403 },
    );
  }

  const now = new Date();
  const secret = generateBase32Secret(20);
  const secretEncrypted = encryptTotpSecret(secret);
  const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);

  // Clean up any expired setup challenges, supersede previous challenge, and insert new one
  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx
      .delete(totpSetupChallenges)
      .where(lt(totpSetupChallenges.expiresAt, now));
    await tx
      .delete(totpSetupChallenges)
      .where(eq(totpSetupChallenges.userId, dbUser.id));
    await tx.insert(totpSetupChallenges).values({
      userId: dbUser.id,
      secretEncrypted,
      expiresAt,
    });
  });

  const otpauthUri = buildOtpAuthUri({
    email: dbUser.email,
    secret,
    issuer: "GCEC",
  });

  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: "M",
  });

  return NextResponse.json(
    {
      qrDataUrl,
      manualKey: secret,
      expiresAt: expiresAt.toISOString(),
      expiresInSec: CHALLENGE_TTL_MS / 1000,
      alreadyConnected: Boolean(
        dbUser.totpEnabled && dbUser.totpSecretEncrypted,
      ),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx
      .delete(totpSetupChallenges)
      .where(lt(totpSetupChallenges.expiresAt, new Date()));

    const dbUser = await resolveSessionDbUser(session);
    if (dbUser) {
      await tx
        .delete(totpSetupChallenges)
        .where(eq(totpSetupChallenges.userId, dbUser.id));
    }
  });

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
