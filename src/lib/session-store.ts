import crypto from "crypto";
import { and, asc, desc, eq, gt, inArray, ne } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { sessions, users } from "@/db/schema";
import { sendBrevoLoginAlertEmail } from "./otp";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours absolute lifetime
export const SESSION_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 min idle timeout (#29)
const ACTIVITY_SLIDE_THROTTLE_MS = 60 * 1000; // Slide last_activity_at at most once per minute

// Concurrent active session limits per portal (#32)
const MAX_CONCURRENT_SESSIONS: Record<"STUDENT" | "INSTITUTE" | "A2A", number> = {
  A2A: 1,
  INSTITUTE: 3,
  STUDENT: 3,
};

/** Creates a revocable server-side session row and returns its opaque ID (`sid`). */
export async function createDbSession(params: {
  dbUserId: number;
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  role: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  email?: string | null;
  name?: string | null;
}): Promise<string> {
  const sid = crypto.randomBytes(24).toString("hex");
  const orgType =
    params.portal === "A2A"
      ? "A2A"
      : params.portal === "INSTITUTE"
        ? "INSTITUTE"
        : null;
  const ip = params.ipAddress?.trim().slice(0, 128) || null;
  const ua = params.userAgent?.trim().slice(0, 250) || null;
  const now = new Date();
  const idleCutoff = new Date(now.getTime() - SESSION_INACTIVITY_TIMEOUT_MS);

  const shouldAlertNewDevice = await withRlsContext(
    { mode: "auth_system" },
    async (tx) => {
      const existing = await tx
        .select({
          id: sessions.id,
          ipAddress: sessions.ipAddress,
          userAgent: sessions.userAgent,
          createdAt: sessions.createdAt,
        })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, params.dbUserId),
            gt(sessions.expiresAt, now),
            gt(sessions.lastActivityAt, idleCutoff),
          ),
        )
        .orderBy(asc(sessions.createdAt));

      const isUnrecognizedDevice =
        existing.length > 0 &&
        (Boolean(ip) || Boolean(ua)) &&
        !existing.some((s) => s.ipAddress === ip && s.userAgent === ua);

      await tx.insert(sessions).values({
        id: sid,
        userId: params.dbUserId,
        organizationType: orgType,
        role: params.role,
        ipAddress: ip,
        userAgent: ua,
        lastActivityAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      });

      // Enforce concurrent session limit (#32): revoke oldest sessions over cap
      const maxAllowed = MAX_CONCURRENT_SESSIONS[params.portal];
      const overflow = existing.length + 1 - maxAllowed;
      if (overflow > 0) {
        const toRevoke = existing.slice(0, overflow).map((s) => s.id);
        await tx.delete(sessions).where(inArray(sessions.id, toRevoke));
      }

      return isUnrecognizedDevice;
    },
  );

  if (shouldAlertNewDevice && params.email) {
    void sendBrevoLoginAlertEmail(params.email, {
      portal: params.portal,
      recipientName: params.name ?? undefined,
      recipientEmail: params.email,
      ipAddress: ip,
      userAgent: ua,
    });
  }

  return sid;
}

/**
 * Verifies that the session row still exists, is unexpired (absolute 8h and
 * 30m inactivity timeout), and its owning user is still active. Slides
 * `last_activity_at` on active requests (throttled to once per minute).
 */
export async function isDbSessionActive(
  sid: string,
  dbUserId: number,
): Promise<boolean> {
  const now = new Date();
  const idleCutoff = new Date(now.getTime() - SESSION_INACTIVITY_TIMEOUT_MS);

  const [row] = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .select({
        id: sessions.id,
        lastActivityAt: sessions.lastActivityAt,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.id, sid),
          eq(sessions.userId, dbUserId),
          gt(sessions.expiresAt, now),
          gt(sessions.lastActivityAt, idleCutoff),
          eq(users.isActive, true),
        ),
      )
      .limit(1),
  );

  if (!row) return false;

  if (now.getTime() - row.lastActivityAt.getTime() >= ACTIVITY_SLIDE_THROTTLE_MS) {
    await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .update(sessions)
        .set({ lastActivityAt: now })
        .where(eq(sessions.id, sid)),
    ).catch(() => {});
  }

  return true;
}

export interface ActiveSessionSummary {
  id: string;
  organizationType: string | null;
  role: string;
  ipAddress: string | null;
  userAgent: string | null;
  lastActivityAt: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

/** Lists unexpired, non-idle active sessions owned by a user (#37). */
export async function listUserActiveSessions(
  dbUserId: number,
  currentSid?: string,
): Promise<ActiveSessionSummary[]> {
  const now = new Date();
  const idleCutoff = new Date(now.getTime() - SESSION_INACTIVITY_TIMEOUT_MS);

  const rows = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .select({
        id: sessions.id,
        organizationType: sessions.organizationType,
        role: sessions.role,
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
        lastActivityAt: sessions.lastActivityAt,
        createdAt: sessions.createdAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, dbUserId),
          gt(sessions.expiresAt, now),
          gt(sessions.lastActivityAt, idleCutoff),
        ),
      )
      .orderBy(desc(sessions.lastActivityAt)),
  );

  return rows.map((r) => ({
    id: r.id,
    organizationType: r.organizationType,
    role: r.role,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    lastActivityAt: r.lastActivityAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    isCurrent: Boolean(currentSid && r.id === currentSid),
  }));
}

/** Revokes a session only if owned by `dbUserId` (#37). */
export async function revokeUserOwnedSession(
  dbUserId: number,
  targetSid: string,
): Promise<boolean> {
  const deleted = await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .delete(sessions)
      .where(and(eq(sessions.id, targetSid), eq(sessions.userId, dbUserId)))
      .returning({ id: sessions.id }),
  );
  return deleted.length > 0;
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
