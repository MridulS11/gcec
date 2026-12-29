import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gt, ilike, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withRlsContext, withSessionRls } from "@/db/rls";
import { a2aStaffMembers, sessions, users } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { SESSION_INACTIVITY_TIMEOUT_MS } from "@/lib/session-store";

const RevokeBodySchema = z.object({
  sid: z.string().min(1).optional(),
  targetEmail: z.string().email().optional(),
});

function isWithinA2AScope(
  caller: { isSuperAdmin: boolean; scopedDepartmentIds: number[] },
  target: { isSuperAdmin: boolean; accessLevel: string; scopedDepartmentIds: unknown },
): boolean {
  if (caller.isSuperAdmin) return true;
  if (target.isSuperAdmin || target.accessLevel === "SUPER_ADMIN") return false;
  if (caller.scopedDepartmentIds.length === 0) return true;
  const targetDepts = Array.isArray(target.scopedDepartmentIds)
    ? target.scopedDepartmentIds.filter((x): x is number => typeof x === "number")
    : [];
  return targetDepts.some((id) => caller.scopedDepartmentIds.includes(id));
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
    const ctx = await resolveA2AContext(session.email);
    if (!ctx.isAuthorized || (!ctx.isSuperAdmin && !ctx.permissions.sessions.view)) {
      return NextResponse.json(
        { error: "You do not have permission to view active sessions." },
        { status: 403 },
      );
    }

    const { page, pageSize, offset, pattern } = parsePaginationParams(
      req.nextUrl.searchParams,
      { defaultPageSize: 15 },
    );

    const staffWhere = pattern
      ? or(
          ilike(a2aStaffMembers.fullName, pattern),
          ilike(a2aStaffMembers.email, pattern),
          ilike(a2aStaffMembers.staffCode, pattern),
          ilike(a2aStaffMembers.designation, pattern),
        )
      : undefined;

    const allStaff = await db
      .select()
      .from(a2aStaffMembers)
      .where(staffWhere);

    const visibleStaff = allStaff.filter((s) => isWithinA2AScope(ctx, s));
    if (visibleStaff.length === 0) {
      return NextResponse.json({
        sessions: [],
        pagination: buildPaginationMeta(0, page, pageSize),
      });
    }

    const staffByEmail = new Map(
      visibleStaff.map((s) => [s.email.trim().toLowerCase(), s]),
    );
    const allowedEmails = Array.from(staffByEmail.keys());
    const now = new Date();
    const idleCutoff = new Date(now.getTime() - SESSION_INACTIVITY_TIMEOUT_MS);

    const activeRows = await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .select({
          id: sessions.id,
          role: sessions.role,
          ipAddress: sessions.ipAddress,
          userAgent: sessions.userAgent,
          lastActivityAt: sessions.lastActivityAt,
          createdAt: sessions.createdAt,
          expiresAt: sessions.expiresAt,
          email: users.email,
          fullName: users.fullName,
        })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(
          and(
            eq(users.userCategory, "A2A_STAFF"),
            inArray(users.email, allowedEmails),
            gt(sessions.expiresAt, now),
            gt(sessions.lastActivityAt, idleCutoff),
          ),
        )
        .orderBy(desc(sessions.lastActivityAt)),
    );

    const total = activeRows.length;
    const paged = activeRows.slice(offset, offset + pageSize).map((r) => {
      const staff = staffByEmail.get(r.email.trim().toLowerCase());
      return {
        id: r.id,
        userName: staff?.fullName || r.fullName || r.email,
        userEmail: r.email,
        userCode: staff?.staffCode ?? null,
        roleLabel: staff?.roleName || staff?.designation || r.role,
        ipAddress: r.ipAddress,
        userAgent: r.userAgent,
        lastActivityAt: r.lastActivityAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        expiresAt: r.expiresAt.toISOString(),
        isCurrent: Boolean(session.sid && r.id === session.sid),
      };
    });

    return NextResponse.json(
      {
        sessions: paged,
        pagination: buildPaginationMeta(total, page, pageSize),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
    const ctx = await resolveA2AContext(session.email);
    if (!ctx.isAuthorized || (!ctx.isSuperAdmin && !ctx.permissions.sessions.manage)) {
      return NextResponse.json(
        { error: "You do not have permission to revoke active sessions." },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = RevokeBodySchema.safeParse(body);
    if (!parsed.success || (!parsed.data.sid && !parsed.data.targetEmail)) {
      return NextResponse.json(
        { error: "Provide a session ID or targetEmail." },
        { status: 400 },
      );
    }

    if (parsed.data.targetEmail) {
      const email = parsed.data.targetEmail.trim().toLowerCase();
      const [target] = await db
        .select()
        .from(a2aStaffMembers)
        .where(eq(a2aStaffMembers.email, email))
        .limit(1);
      if (!target || !isWithinA2AScope(ctx, target)) {
        return NextResponse.json(
          { error: "Target staff member not found or outside your scope." },
          { status: 403 },
        );
      }
      const deletedCount = await withRlsContext({ mode: "auth_system" }, async (tx) => {
        const userRows = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.email, email), eq(users.userCategory, "A2A_STAFF")));
        if (userRows.length === 0) return 0;
        const deleted = await tx
          .delete(sessions)
          .where(inArray(sessions.userId, userRows.map((u) => u.id)))
          .returning({ id: sessions.id });
        return deleted.length;
      });
      await recordA2AActivity({
        actorEmail: session.email,
        actorName: ctx.staff?.fullName ?? session.name,
        actorStaffCode: ctx.staff?.staffCode ?? null,
        action: "STAFF_SESSIONS_REVOKED",
        entityType: "STAFF",
        entityLabel: target.fullName || email,
        details: `Revoked ${deletedCount} active A2A session(s) for ${email}`,
      });
      return NextResponse.json({ ok: true, revokedCount: deletedCount });
    }

    const targetSid = parsed.data.sid!;
    const [targetSession] = await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .select({ id: sessions.id, email: users.email })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(and(eq(sessions.id, targetSid), eq(users.userCategory, "A2A_STAFF")))
        .limit(1),
    );
    if (!targetSession) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }
    const targetEmail = targetSession.email.trim().toLowerCase();
    const [targetStaff] = await db
      .select()
      .from(a2aStaffMembers)
      .where(eq(a2aStaffMembers.email, targetEmail))
      .limit(1);
    if (!targetStaff || !isWithinA2AScope(ctx, targetStaff)) {
      return NextResponse.json(
        { error: "Cannot revoke a session outside your scope." },
        { status: 403 },
      );
    }

    await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx.delete(sessions).where(eq(sessions.id, targetSid)),
    );
    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "STAFF_SESSIONS_REVOKED",
      entityType: "STAFF",
      entityLabel: targetStaff.fullName || targetEmail,
      details: `Revoked 1 active A2A session for ${targetEmail}`,
    });

    return NextResponse.json({
      ok: true,
      revokedCurrent: targetSid === session.sid,
    });
  });
}
