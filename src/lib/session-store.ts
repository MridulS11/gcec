import crypto from "crypto";
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { sessions, users } from "@/db/schema";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

/** Creates a revocable server-side session row and returns its opaque ID (`sid`). */
export async function createDbSession(params: {
  dbUserId: number;
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  role: string;
}): Promise<string> {
  const sid = crypto.randomBytes(24).toString("hex");
  const orgType =
    params.portal === "A2A"
      ? "A2A"
      : params.portal === "INSTITUTE"
        ? "INSTITUTE"
        : null;

  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx.insert(sessions).values({
      id: sid,
      userId: params.dbUserId,
      organizationType: orgType,
      role: params.role,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
  });

  return sid;
}

/**
 * Verifies that the session row still exists, is unexpired, and its owning user
 * is still active. Fails closed on any lookup mismatch.
 */
export async function isDbSessionActive(
  sid: string,
  dbUserId: number,
): Promise<boolean> {
  const [row] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .select({ id: sessions.id })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.id, sid),
          eq(sessions.userId, dbUserId),
          gt(sessions.expiresAt, new Date()),
          eq(users.isActive, true),
        ),
      )
      .limit(1),
  );

  return Boolean(row);
}

/** Revokes a single session by its `sid`. */
export async function revokeDbSession(sid: string): Promise<void> {
  await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx.delete(sessions).where(eq(sessions.id, sid)),
  );
}

/** Revokes every active session for a given `users.id`. */
export async function revokeAllUserSessions(dbUserId: number): Promise<void> {
  await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx.delete(sessions).where(eq(sessions.userId, dbUserId)),
  );
}

/** Revokes every active session for a user except the provided `currentSid`. */
export async function revokeOtherUserSessions(
  dbUserId: number,
  currentSid?: string,
): Promise<void> {
  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    if (!currentSid) {
      await tx.delete(sessions).where(eq(sessions.userId, dbUserId));
      return;
    }
    await tx
      .delete(sessions)
      .where(and(eq(sessions.userId, dbUserId), ne(sessions.id, currentSid)));
  });
}

/** Revokes every active session for users matching an email (and optional category). */
export async function revokeSessionsByEmail(
  email: string,
  userCategory?: "APPLICANT" | "INSTITUTE_STAFF" | "A2A_STAFF",
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withRlsContext({ mode: "auth_system" }, async (tx) => {
    const rows = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        userCategory
          ? and(eq(users.email, normalized), eq(users.userCategory, userCategory))
          : eq(users.email, normalized),
      );
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return;
    await tx.delete(sessions).where(inArray(sessions.userId, ids));
  });
}
