import crypto from "crypto";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { totpLoginChallenges, users } from "@/db/schema";

const TOTP_LOGIN_CHALLENGE_TTL_MS = 5 * 60 * 1000;

/**
 * Creates a server-side single-use TOTP login challenge bound to `jti`.
 * Purges expired rows for this user at the same time.
 */
export async function createTotpLoginChallenge(userId: number): Promise<string> {
  const now = new Date();
  await db
    .delete(totpLoginChallenges)
    .where(
      and(
        eq(totpLoginChallenges.userId, userId),
        lt(totpLoginChallenges.expiresAt, now),
      ),
    );

  const jti = crypto.randomBytes(16).toString("hex");
  await db.insert(totpLoginChallenges).values({
    id: jti,
    userId,
    attempts: 0,
    expiresAt: new Date(now.getTime() + TOTP_LOGIN_CHALLENGE_TTL_MS),
  });

  return jti;
}

/**
 * Atomically marks a 30-second TOTP time-step as consumed for `userId`
 * to prevent replaying a valid 6-digit code within its acceptance window.
 */
export async function claimTotpTimeStep(
  userId: number,
  step: number,
): Promise<boolean> {
  const [claimed] = await db
    .update(users)
    .set({
      totpLastUsedStep: step,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(users.id, userId),
        or(
          isNull(users.totpLastUsedStep),
          lt(users.totpLastUsedStep, step),
        ),
      ),
    )
    .returning({ id: users.id });

  return Boolean(claimed);
}
