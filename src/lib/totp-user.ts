import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { users } from "@/db/schema";
import type { SessionPayload } from "@/lib/demo-session";
import { hashPassword } from "@/lib/password";

const PORTAL_TO_CATEGORY: Record<
  SessionPayload["portal"],
  "APPLICANT" | "INSTITUTE_STAFF" | "A2A_STAFF"
> = {
  STUDENT: "APPLICANT",
  INSTITUTE: "INSTITUTE_STAFF",
  A2A: "A2A_STAFF",
};

export async function resolveSessionDbUser(
  session: SessionPayload,
  opts?: { createIfDemoMissing?: boolean },
): Promise<typeof users.$inferSelect | null> {
  const userCategory = PORTAL_TO_CATEGORY[session.portal];
  const email = session.email.trim().toLowerCase();

  return withRlsContext({ mode: "auth_system" }, async (tx) => {
    const idMatch = /^user-(\d+)$/.exec(session.userId);
    if (idMatch) {
      const numericId = Number(idMatch[1]);
      if (Number.isInteger(numericId) && numericId > 0) {
        const [byId] = await tx
          .select()
          .from(users)
          .where(eq(users.id, numericId))
          .limit(1);
        if (byId) return byId;
      }
    }

    const [byEmail] = await tx
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.userCategory, userCategory)))
      .limit(1);

    if (byEmail) return byEmail;

    if (!opts?.createIfDemoMissing) return null;

    const randomPassword = crypto.randomBytes(24).toString("hex");
    const passwordHash = await hashPassword(randomPassword);
    const [inserted] = await tx
      .insert(users)
      .values({
        email,
        passwordHash,
        fullName: session.name || email.split("@")[0] || "User",
        userCategory,
        isEmailVerified: true,
        isActive: true,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) return inserted;

    const [refetched] = await tx
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.userCategory, userCategory)))
      .limit(1);

    return refetched ?? null;
  });
}
