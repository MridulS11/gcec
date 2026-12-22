import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { decryptTotpSecret, verifyTotpCode } from "@/lib/totp";
import { resolveSessionDbUser } from "@/lib/totp-user";

const DisconnectSchema = z.object({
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
  const parsed = DisconnectSchema.safeParse(body);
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

  if (!dbUser.totpEnabled || !dbUser.totpSecretEncrypted) {
    return NextResponse.json(
      { error: "Authenticator app is not currently connected." },
      { status: 400 },
    );
  }

  const secret = decryptTotpSecret(dbUser.totpSecretEncrypted);
  if (!secret) {
    return NextResponse.json(
      { error: "Unable to verify authenticator secret. Please contact support." },
      { status: 500 },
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

  await db
    .update(users)
    .set({
      totpEnabled: false,
      totpSecretEncrypted: null,
      totpEnrolledAt: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, dbUser.id));

  return NextResponse.json(
    { ok: true, connected: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
