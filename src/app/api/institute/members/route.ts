import { NextRequest, NextResponse } from "next/server";
import { revokeSessionsByEmail } from "@/lib/session-store";
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  instituteDepartments,
  instituteInvitations,
  instituteMembers,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  extractDepartmentIds,
  getAccessibleDepartmentIds,
  isDepartmentScoped,
  isScopedTargetWithinAccess,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({
      members: [],
      pagination: buildPaginationMeta(1, 10, 0),
    });
  }

  if (!ctx.permissions.members.view && !ctx.permissions.rolesAccess.view) {
    return NextResponse.json(
      { error: "You do not have permission to view institute members." },
      { status: 403 },
    );
  }

  const sp = req.nextUrl.searchParams;
  const { page, pageSize, offset, pattern } = parsePaginationParams(sp, {
    defaultPageSize: 10,
  });
  const roleIdParam = sp.get("roleId");
  const deptIdParam = sp.get("departmentId");

  const conditions: SQL[] = [eq(instituteMembers.instituteId, ctx.institute.id)];
  const deptScoped = isDepartmentScoped(ctx);
  let accessibleDeptIds: number[] = [];

  if (deptScoped) {
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    accessibleDeptIds = getAccessibleDepartmentIds(ctx, allDepts);
    if (accessibleDeptIds.length === 0) {
      return NextResponse.json({
        members: [],
        pagination: buildPaginationMeta(1, pageSize, 0),
      });
    }

    conditions.push(eq(instituteMembers.accessLevel, "CUSTOM"));
    const overlapCond = or(
      ...accessibleDeptIds.map(
        (id) =>
          sql`${instituteMembers.scopedDepartmentIds} @> ${JSON.stringify([id])}::jsonb`,
      ),
    );
    if (overlapCond) conditions.push(overlapCond);
  }

  if (pattern) {
    const searchCond = or(
      ilike(instituteMembers.fullName, pattern),
      ilike(instituteMembers.email, pattern),
      ilike(instituteMembers.phone, pattern),
      ilike(instituteMembers.memberCode, pattern),
      ilike(instituteMembers.designation, pattern),
      ilike(instituteMembers.roleName, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  if (roleIdParam && roleIdParam !== "ALL") {
    if (roleIdParam === "SUPER_ADMIN") {
      const saCond = or(
        eq(instituteMembers.isCreator, true),
        eq(instituteMembers.accessLevel, "SUPER_ADMIN"),
      );
      if (saCond) conditions.push(saCond);
    } else if (roleIdParam === "NONE" || roleIdParam === "UNASSIGNED") {
      conditions.push(
        and(
          sql`${instituteMembers.roleId} IS NULL`,
          eq(instituteMembers.isCreator, false),
          sql`${instituteMembers.accessLevel} <> 'SUPER_ADMIN'`,
        )!,
      );
    } else {
      const numericRole = roleIdParam.startsWith("ROLE:")
        ? roleIdParam.slice(5)
        : roleIdParam;
      const parsedRole = Number.parseInt(numericRole, 10);
      if (Number.isFinite(parsedRole) && parsedRole > 0) {
        conditions.push(eq(instituteMembers.roleId, parsedRole));
      }
    }
  }

  if (deptIdParam && deptIdParam !== "ALL") {
    if (deptIdParam === "INSTITUTE_WIDE") {
      if (deptScoped) {
        return NextResponse.json({
          members: [],
          pagination: buildPaginationMeta(1, pageSize, 0),
        });
      }
      const wideCond = or(
        eq(instituteMembers.accessLevel, "SUPER_ADMIN"),
        eq(instituteMembers.accessLevel, "VC_REGISTRAR"),
        sql`jsonb_array_length(${instituteMembers.scopedDepartmentIds}) = 0`,
      );
      if (wideCond) conditions.push(wideCond);
    } else {
      const numericDept = deptIdParam.startsWith("DEPT:")
        ? deptIdParam.slice(5)
        : deptIdParam;
      const parsedDept = Number.parseInt(numericDept, 10);
      if (Number.isFinite(parsedDept) && parsedDept > 0) {
        if (deptScoped) {
          if (!accessibleDeptIds.includes(parsedDept)) {
            return NextResponse.json({
              members: [],
              pagination: buildPaginationMeta(1, pageSize, 0),
            });
          }
          conditions.push(
            sql`${instituteMembers.scopedDepartmentIds} @> ${JSON.stringify([parsedDept])}::jsonb`,
          );
        } else {
          const deptCond = or(
            eq(instituteMembers.accessLevel, "SUPER_ADMIN"),
            eq(instituteMembers.accessLevel, "VC_REGISTRAR"),
            sql`jsonb_array_length(${instituteMembers.scopedDepartmentIds}) = 0`,
            sql`${instituteMembers.scopedDepartmentIds} @> ${JSON.stringify([parsedDept])}::jsonb`,
          );
          if (deptCond) conditions.push(deptCond);
        }
      }
    }
  }

  const whereClause = and(...conditions);

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(instituteMembers).where(whereClause),
    db
      .select()
      .from(instituteMembers)
      .where(whereClause)
      .orderBy(
        desc(instituteMembers.isCreator),
        instituteMembers.createdAt,
        instituteMembers.id,
      )
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    members: rows,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to remove members." },
      { status: 403 },
    );
  }

  const authorized =
    ctx.isSuperAdmin ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.permissions.members.manage ||
    ctx.permissions.rolesAccess.manage;

  if (!authorized) {
    return NextResponse.json(
      { error: "You do not have permission to remove institute members." },
      { status: 403 },
    );
  }

  const queryMemberId = Number(req.nextUrl.searchParams.get("memberId"));
  let memberId =
    Number.isInteger(queryMemberId) && queryMemberId > 0 ? queryMemberId : 0;

  if (!memberId) {
    const body = await req.json().catch(() => null);
    if (body && typeof body.memberId === "number" && body.memberId > 0) {
      memberId = body.memberId;
    }
  }

  if (!memberId) {
    return NextResponse.json(
      { error: "Valid memberId is required." },
      { status: 400 },
    );
  }

  const [target] = await db
    .select()
    .from(instituteMembers)
    .where(
      and(
        eq(instituteMembers.id, memberId),
        eq(instituteMembers.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }

  if (target.isCreator) {
    return NextResponse.json(
      { error: "The institute creator (Super-Admin) cannot be removed." },
      { status: 403 },
    );
  }

  if (isDepartmentScoped(ctx)) {
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    if (
      !isScopedTargetWithinAccess(
        ctx,
        target.accessLevel,
        extractDepartmentIds(target.scopedDepartmentIds),
        allDepts,
      )
    ) {
      return NextResponse.json(
        { error: "You can only remove members within your assigned department." },
        { status: 403 },
      );
    }
  }

  const actorEmail = session.email.trim().toLowerCase();
  const targetEmail = target.email.trim().toLowerCase();

  if (targetEmail === actorEmail) {
    return NextResponse.json(
      { error: "You cannot remove yourself from the institute." },
      { status: 400 },
    );
  }

  await db
    .delete(instituteMembers)
    .where(
      and(
        eq(instituteMembers.id, target.id),
        eq(instituteMembers.instituteId, ctx.institute.id),
      ),
    );
  await revokeSessionsByEmail(targetEmail, "INSTITUTE_STAFF");

  // Mark ACCEPTED/PENDING invitations for this email as REMOVED so sync won't re-add them
  await db
    .update(instituteInvitations)
    .set({ status: "REMOVED" })
    .where(
      and(
        eq(instituteInvitations.instituteId, ctx.institute.id),
        eq(instituteInvitations.invitedEmail, targetEmail),
        inArray(instituteInvitations.status, ["ACCEPTED", "PENDING"]),
      ),
    );

  const scopedIds = Array.isArray(target.scopedDepartmentIds)
    ? (target.scopedDepartmentIds as unknown[]).filter(
        (id): id is number => typeof id === "number",
      )
    : [];

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "MEMBER_REMOVED",
    entityType: "MEMBER",
    entityLabel: `${target.fullName || target.email}${target.memberCode ? ` (${target.memberCode})` : ""}`,
    departmentId: scopedIds[0] ?? null,
    details: `Removed ${target.email} (${target.designation}) from institute`,
  });

  return NextResponse.json({ ok: true });
}
