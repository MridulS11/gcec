import { NextRequest, NextResponse } from "next/server";
import { revokeSessionsByEmail } from "@/lib/session-store";
import { readStepUpHeaders, verifyStepUpAuth } from "@/lib/step-up-auth";
import {
  and,
  count,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  instituteDepartments,
  instituteInvitations,
  instituteMembers,
  institutes,
} from "@/db/schema";
import { z } from "zod";
import { getServerSession } from "@/lib/demo-session";
import {
  FULL_PERMISSIONS,
  extractDepartmentIds,
  getAccessibleDepartmentIds,
  isDepartmentScoped,
  isScopedTargetWithinAccess,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { formatZodError } from "@/lib/form-errors";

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

  return withSessionRls(session, async () => {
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
      conditions.push(eq(instituteMembers.accessLevel, "SUPER_ADMIN"));
    } else if (roleIdParam === "NONE" || roleIdParam === "UNASSIGNED") {
      conditions.push(
        and(
          sql`${instituteMembers.roleId} IS NULL`,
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
        sql`CASE WHEN ${instituteMembers.accessLevel} = 'SUPER_ADMIN' THEN 0 ELSE 1 END`,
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
  }, { instituteId: ctx.institute.id });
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

  return withSessionRls(session, async () => {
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

  const stepUp = await verifyStepUpAuth({
    session,
    ...readStepUpHeaders(req.headers),
  });
  if (!stepUp.ok) {
    return NextResponse.json(
      { error: stepUp.error, stepUpRequired: true },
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

  if (target.accessLevel === "SUPER_ADMIN") {
    return NextResponse.json(
      {
        error:
          "The current Institute Super-Admin cannot be removed. Transfer Super-Admin privileges to another member first.",
      },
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
  }, { instituteId: ctx.institute.id });
}

const TransferSuperAdminSchema = z.object({
  action: z.literal("TRANSFER_SUPER_ADMIN"),
  targetMemberId: z.number().int().positive(),
  stepUpPassword: z.string().optional(),
  stepUpTotpCode: z.string().optional(),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to transfer Super-Admin privileges." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.isSuperAdmin || ctx.accessLevel !== "SUPER_ADMIN") {
    return NextResponse.json(
      {
        error:
          "Only the current Institute Super-Admin can transfer Super-Admin privileges.",
      },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = TransferSuperAdminSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid transfer request."),
      { status: 400 },
    );
  }

  const stepUp = await verifyStepUpAuth({
    session,
    currentPassword: parsed.data.stepUpPassword,
    currentTotpCode: parsed.data.stepUpTotpCode,
  });
  if (!stepUp.ok) {
    return NextResponse.json(
      { error: stepUp.error, stepUpRequired: true },
      { status: 403 },
    );
  }

  const [target] = await db
    .select()
    .from(instituteMembers)
    .where(
      and(
        eq(instituteMembers.id, parsed.data.targetMemberId),
        eq(instituteMembers.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }

  if (target.id === ctx.member?.id || target.accessLevel === "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "This member is already the Institute Super-Admin." },
      { status: 400 },
    );
  }

  const now = new Date();
  const nextOwnerEmail = target.email.trim().toLowerCase();

  await db.transaction(async (tx) => {
    // 1. Demote the outgoing Super-Admin first so the partial unique index stays satisfied.
    await tx
      .update(instituteMembers)
      .set({
        accessLevel: "VC_REGISTRAR",
        roleId: null,
        roleName: "VC / Registrar",
        hasCustomAccess: false,
        permissions: FULL_PERMISSIONS,
        scopedDepartmentIds: [],
        updatedAt: now,
      })
      .where(
        and(
          eq(instituteMembers.instituteId, ctx.institute.id),
          eq(instituteMembers.accessLevel, "SUPER_ADMIN"),
        ),
      );

    // 2. Promote the selected member to be the sole Institute Super-Admin.
    await tx
      .update(instituteMembers)
      .set({
        accessLevel: "SUPER_ADMIN",
        roleId: null,
        roleName: null,
        hasCustomAccess: false,
        permissions: FULL_PERMISSIONS,
        scopedDepartmentIds: [],
        updatedAt: now,
      })
      .where(
        and(
          eq(instituteMembers.id, target.id),
          eq(instituteMembers.instituteId, ctx.institute.id),
        ),
      );

    // 3. Move institute ownership email to the new Super-Admin.
    await tx
      .update(institutes)
      .set({ ownerEmail: nextOwnerEmail })
      .where(eq(institutes.id, ctx.institute.id));
  });

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "SUPER_ADMIN_TRANSFERRED",
    entityType: "MEMBER",
    entityLabel: `${target.fullName || target.email}${target.memberCode ? ` (${target.memberCode})` : ""}`,
    departmentId: null,
    details: `Transferred Institute Super-Admin from ${session.email} to ${nextOwnerEmail}`,
  });

  return NextResponse.json({
    ok: true,
    newSuperAdminEmail: nextOwnerEmail,
    newSuperAdminMemberId: target.id,
  });
  }, { instituteId: ctx.institute.id });
}
