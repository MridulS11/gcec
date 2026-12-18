import { NextRequest, NextResponse } from "next/server";
import { desc, eq, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { totpSetupChallenges, users } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  verifyTotpCode,
} from "@/lib/totp";
import { resolveSessionDbUser } from "@/lib/totp-user";

const VerifyTotpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter a valid 6-digit authenticator code."),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = VerifyTotpSchema.safeParse(body);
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

  const dbUser = await resolveSessionDbUser(session);
  if (!dbUser || !dbUser.isActive) {
    return NextResponse.json(
      { error: "Account not found or inactive." },
      { status: 403 },
    );
  }

  const now = new Date();
  // Purge expired setup challenges first
  await db
    .delete(totpSetupChallenges)
    .where(lt(totpSetupChallenges.expiresAt, now));

  const [challenge] = await db
    .select()
    .from(totpSetupChallenges)
    .where(eq(totpSetupChallenges.userId, dbUser.id))
    .orderBy(desc(totpSetupChallenges.id))
    .limit(1);

  if (!challenge || challenge.expiresAt <= now) {
    await db
      .delete(totpSetupChallenges)
      .where(eq(totpSetupChallenges.userId, dbUser.id));
    return NextResponse.json(
      {
        error:
          "Authenticator setup expired or not found. Please generate a new QR code.",
      },
      { status: 400 },
    );
  }

  const secret = decryptTotpSecret(challenge.secretEncrypted);
  if (!secret) {
    await db
      .delete(totpSetupChallenges)
      .where(eq(totpSetupChallenges.userId, dbUser.id));
    return NextResponse.json(
      {
        error:
          "Authenticator setup secret could not be read. Please generate a new QR code.",
      },
      { status: 400 },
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

  // Persist user's encrypted TOTP secret and immediately delete the temporary setup challenge
  await db
    .update(users)
    .set({
      totpSecretEncrypted: encryptTotpSecret(secret),
      totpEnabled: true,
      totpEnrolledAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, dbUser.id));

  await db
    .delete(totpSetupChallenges)
    .where(eq(totpSetupChallenges.userId, dbUser.id));

  return NextResponse.json(
    { ok: true, connected: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
