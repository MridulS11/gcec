import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gt, ilike, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withRlsContext, withSessionRls } from "@/db/rls";
import {
  instituteDepartments,
  instituteMembers,
  sessions,
  users,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  extractDepartmentIds,
  isDepartmentScoped,
  isScopedTargetWithinAccess,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { SESSION_INACTIVITY_TIMEOUT_MS } from "@/lib/session-store";

const RevokeBodySchema = z.object({
  sid: z.string().min(1).optional(),
  targetEmail: z.string().email().optional(),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const canView =
    ctx.isSuperAdmin ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.permissions.sessions.view;
  if (!canView) {
    return NextResponse.json(
      { error: "You do not have permission to view active sessions." },
      { status: 403 },
    );
  }

  return withSessionRls(
    session,
    async () => {
      const { page, pageSize, offset, pattern } = parsePaginationParams(
        req.nextUrl.searchParams,
        { defaultPageSize: 15 },
      );

      const memberCond = pattern
        ? and(
            eq(instituteMembers.instituteId, ctx.institute.id),
            or(
              ilike(instituteMembers.fullName, pattern),
              ilike(instituteMembers.email, pattern),
              ilike(instituteMembers.memberCode, pattern),
              ilike(instituteMembers.designation, pattern),
            ),
          )
        : eq(instituteMembers.instituteId, ctx.institute.id);

      const allMembers = await db
        .select()
        .from(instituteMembers)
        .where(memberCond);

      let visibleMembers = allMembers;
      if (isDepartmentScoped(ctx)) {
        const allDepts = await db
          .select({
            id: instituteDepartments.id,
            parentDepartmentId: instituteDepartments.parentDepartmentId,
          })
          .from(instituteDepartments)
          .where(eq(instituteDepartments.instituteId, ctx.institute.id));
        visibleMembers = allMembers.filter((m) =>
          isScopedTargetWithinAccess(
            ctx,
            m.accessLevel,
            extractDepartmentIds(m.scopedDepartmentIds),
            allDepts,
          ),
        );
      }

      if (visibleMembers.length === 0) {
        return NextResponse.json({
          sessions: [],
          pagination: buildPaginationMeta(0, page, pageSize),
        });
      }

      const memberByEmail = new Map(
        visibleMembers.map((m) => [m.email.trim().toLowerCase(), m]),
      );
      const allowedEmails = Array.from(memberByEmail.keys());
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
              eq(users.userCategory, "INSTITUTE_STAFF"),
              inArray(users.email, allowedEmails),
              gt(sessions.expiresAt, now),
              gt(sessions.lastActivityAt, idleCutoff),
            ),
          )
          .orderBy(desc(sessions.lastActivityAt)),
      );

      const total = activeRows.length;
      const paged = activeRows.slice(offset, offset + pageSize).map((r) => {
        const member = memberByEmail.get(r.email.trim().toLowerCase());
        return {
          id: r.id,
          userName: member?.fullName || r.fullName || r.email,
          userEmail: r.email,
          userCode: member?.memberCode ?? null,
          roleLabel: member?.roleName || member?.designation || r.role,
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
    },
    { instituteId: ctx.institute.id },
  );
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const canManage =
    ctx.isSuperAdmin ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.permissions.sessions.manage;
  if (!canManage) {
    return NextResponse.json(
      { error: "You do not have permission to revoke active sessions." },
      { status: 403 },
    );
  }

  return withSessionRls(
    session,
    async () => {
      const body = await req.json().catch(() => null);
      const parsed = RevokeBodySchema.safeParse(body);
      if (!parsed.success || (!parsed.data.sid && !parsed.data.targetEmail)) {
        return NextResponse.json(
          { error: "Provide a session ID or targetEmail." },
          { status: 400 },
        );
      }

      const allDepts = isDepartmentScoped(ctx)
        ? await db
            .select({
              id: instituteDepartments.id,
              parentDepartmentId: instituteDepartments.parentDepartmentId,
            })
            .from(instituteDepartments)
            .where(eq(instituteDepartments.instituteId, ctx.institute.id))
        : [];

      const canTarget = (m: typeof instituteMembers.$inferSelect) => {
        if (!ctx.isSuperAdmin && m.accessLevel === "SUPER_ADMIN") return false;
        if (!isDepartmentScoped(ctx)) return true;
        return isScopedTargetWithinAccess(
          ctx,
          m.accessLevel,
          extractDepartmentIds(m.scopedDepartmentIds),
          allDepts,
        );
      };

      if (parsed.data.targetEmail) {
        const email = parsed.data.targetEmail.trim().toLowerCase();
        const [member] = await db
          .select()
          .from(instituteMembers)
          .where(
            and(
              eq(instituteMembers.instituteId, ctx.institute.id),
              eq(instituteMembers.email, email),
            ),
          )
          .limit(1);
        if (!member || !canTarget(member)) {
          return NextResponse.json(
            { error: "Member not found or outside your scope." },
            { status: 403 },
          );
        }
        const deletedCount = await withRlsContext({ mode: "auth_system" }, async (tx) => {
          const userRows = await tx
            .select({ id: users.id })
            .from(users)
            .where(
              and(eq(users.email, email), eq(users.userCategory, "INSTITUTE_STAFF")),
            );
          if (userRows.length === 0) return 0;
          const deleted = await tx
            .delete(sessions)
            .where(inArray(sessions.userId, userRows.map((u) => u.id)))
            .returning({ id: sessions.id });
          return deleted.length;
        });
        await recordInstituteActivity({
          instituteId: ctx.institute.id,
          actorEmail: session.email,
          actorName: ctx.member?.fullName ?? session.name,
          actorMemberCode: ctx.member?.memberCode ?? null,
          action: "MEMBER_SESSIONS_REVOKED",
          entityType: "MEMBER",
          entityLabel: member.fullName || email,
          departmentId: extractDepartmentIds(member.scopedDepartmentIds)[0] ?? null,
          details: `Revoked ${deletedCount} active session(s) for ${email}`,
        });
        return NextResponse.json({ ok: true, revokedCount: deletedCount });
      }

      const targetSid = parsed.data.sid!;
      const [targetSession] = await withRlsContext({ mode: "auth_system" }, (tx) =>
        tx
          .select({ id: sessions.id, email: users.email })
          .from(sessions)
          .innerJoin(users, eq(sessions.userId, users.id))
          .where(
            and(
              eq(sessions.id, targetSid),
              eq(users.userCategory, "INSTITUTE_STAFF"),
            ),
          )
          .limit(1),
      );
      if (!targetSession) {
        return NextResponse.json({ error: "Session not found." }, { status: 404 });
      }
      const targetEmail = targetSession.email.trim().toLowerCase();
      const [member] = await db
        .select()
        .from(instituteMembers)
        .where(
          and(
            eq(instituteMembers.instituteId, ctx.institute.id),
            eq(instituteMembers.email, targetEmail),
          ),
        )
        .limit(1);
      if (!member || !canTarget(member)) {
        return NextResponse.json(
          { error: "Cannot revoke a session outside your scope." },
          { status: 403 },
        );
      }

      await withRlsContext({ mode: "auth_system" }, (tx) =>
        tx.delete(sessions).where(eq(sessions.id, targetSid)),
      );
      await recordInstituteActivity({
        instituteId: ctx.institute.id,
        actorEmail: session.email,
        actorName: ctx.member?.fullName ?? session.name,
        actorMemberCode: ctx.member?.memberCode ?? null,
        action: "MEMBER_SESSIONS_REVOKED",
        entityType: "MEMBER",
        entityLabel: member.fullName || targetEmail,
        departmentId: extractDepartmentIds(member.scopedDepartmentIds)[0] ?? null,
        details: `Revoked 1 active session for ${targetEmail}`,
      });

      return NextResponse.json({
        ok: true,
        revokedCurrent: targetSid === session.sid,
      });
    },
    { instituteId: ctx.institute.id },
  );
}
