import crypto from "crypto";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { passwordResetChallenges } from "@/db/schema";

const RESET_CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** Creates a single-use server-side password reset challenge and returns its `jti`. */
export async function createPasswordResetChallenge(params: {
  userId: number;
  email: string;
  userCategory: "APPLICANT" | "INSTITUTE_STAFF" | "A2A_STAFF";
}): Promise<string> {
  const jti = crypto.randomBytes(24).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_CHALLENGE_TTL_MS);

  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    // Opportunistically prune expired challenges for housekeeping
    await tx
      .delete(passwordResetChallenges)
      .where(lt(passwordResetChallenges.expiresAt, now));

    await tx.insert(passwordResetChallenges).values({
      jti,
      userId: params.userId,
      email: params.email.trim().toLowerCase(),
      userCategory: params.userCategory,
      expiresAt,
    });
  });

  return jti;
}

/**
 * Atomically marks a password reset challenge as consumed.
 * Returns `false` if already used, expired, missing, or mismatched.
 */
export async function consumePasswordResetChallenge(params: {
  jti: string;
  email: string;
  userCategory: "APPLICANT" | "INSTITUTE_STAFF" | "A2A_STAFF";
}): Promise<boolean> {
  const now = new Date();
  const [consumed] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .update(passwordResetChallenges)
      .set({ consumedAt: now })
      .where(
        and(
          eq(passwordResetChallenges.jti, params.jti),
          eq(passwordResetChallenges.email, params.email.trim().toLowerCase()),
          eq(passwordResetChallenges.userCategory, params.userCategory),
          isNull(passwordResetChallenges.consumedAt),
          gt(passwordResetChallenges.expiresAt, now),
        ),
      )
      .returning({ jti: passwordResetChallenges.jti }),
  );

  return Boolean(consumed);
}
