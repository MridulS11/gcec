import { NextRequest, NextResponse } from "next/server";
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
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  instituteDepartments,
  instituteInvitations,
  instituteRoles,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  canAccessDepartment,
  getAccessibleDepartmentIds,
  isDepartmentScoped,
  normalizePermissions,
  permissionsDiffer,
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
      invitations: [],
      pagination: buildPaginationMeta(1, 10, 0),
    });
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.members.view && !ctx.permissions.rolesAccess.view) {
    return NextResponse.json(
      { error: "You do not have permission to view invitations." },
      { status: 403 },
    );
  }

  const { page, pageSize, offset, pattern } = parsePaginationParams(
    req.nextUrl.searchParams,
    { defaultPageSize: 10 },
  );

  const conditions: SQL[] = [
    eq(instituteInvitations.instituteId, ctx.institute.id),
  ];

  if (isDepartmentScoped(ctx)) {
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    const accessibleDeptIds = getAccessibleDepartmentIds(ctx, allDepts);
    if (accessibleDeptIds.length === 0) {
      return NextResponse.json({
        invitations: [],
        pagination: buildPaginationMeta(1, pageSize, 0),
      });
    }

    conditions.push(eq(instituteInvitations.accessLevel, "CUSTOM"));
    const scopeCond = or(
      inArray(instituteInvitations.departmentId, accessibleDeptIds),
      ...accessibleDeptIds.map(
        (id) =>
          sql`${instituteInvitations.scopedDepartmentIds} @> ${JSON.stringify([id])}::jsonb`,
      ),
    );
    if (scopeCond) conditions.push(scopeCond);
  }

  if (pattern) {
    const searchCond = or(
      ilike(instituteInvitations.invitedEmail, pattern),
      ilike(instituteInvitations.designation, pattern),
      ilike(instituteInvitations.roleName, pattern),
      ilike(instituteInvitations.status, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = and(...conditions);

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(instituteInvitations).where(whereClause),
    db
      .select()
      .from(instituteInvitations)
      .where(whereClause)
      .orderBy(desc(instituteInvitations.createdAt), desc(instituteInvitations.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    invitations: rows,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
  }, { instituteId: ctx.institute.id });
}

const SectionPermSchema = z.object({
  view: z.boolean(),
  manage: z.boolean(),
});

const InviteSchema = z.object({
  invitedEmail: z.string().email(),
  designation: z.string().min(2).max(80),
  departmentId: z.number().int().positive().optional(),
  roleId: z.number().int().positive("Please select a role for this invite"),
  addExtraAccess: z.boolean().default(false),
  accessLevel: z.enum(["VC_REGISTRAR", "CUSTOM"]).optional(),
  permissions: z
    .object({
      departments: SectionPermSchema,
      courses: SectionPermSchema,
      members: SectionPermSchema,
      referredStudents: SectionPermSchema,
      rolesAccess: SectionPermSchema,
      activity: SectionPermSchema.extend({
        showSensitive: z.boolean().optional(),
      }).optional(),
      sessions: SectionPermSchema.optional(),
    })
    .optional(),
  scopedDepartmentIds: z.array(z.number().int().positive()).optional(),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Only validated institutes can send member invites." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.members.manage) {
    return NextResponse.json(
      { error: "You do not have permission to invite institute members." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = InviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid invite details"),
      { status: 400 },
    );
  }

  const [role] = await db
    .select()
    .from(instituteRoles)
    .where(
      and(
        eq(instituteRoles.id, parsed.data.roleId),
        eq(instituteRoles.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!role) {
    return NextResponse.json(
      { error: "Selected role not found for this institute." },
      { status: 400 },
    );
  }

  const baseLevel =
    role.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM";
  const basePerms = normalizePermissions(baseLevel, role.permissions);
  const baseScope =
    baseLevel === "VC_REGISTRAR"
      ? []
      : Array.isArray(role.scopedDepartmentIds)
        ? (role.scopedDepartmentIds as unknown[]).filter(
            (id): id is number => typeof id === "number",
          )
        : [];

  let effectiveLevel: "VC_REGISTRAR" | "CUSTOM" = baseLevel;
  let effectivePerms = basePerms;
  let effectiveScope = baseScope;
  let hasCustomAccess = false;

  if (parsed.data.addExtraAccess) {
    effectiveLevel = parsed.data.accessLevel ?? baseLevel;
    effectivePerms = normalizePermissions(
      effectiveLevel,
      parsed.data.permissions ?? basePerms,
    );
    effectiveScope =
      effectiveLevel === "VC_REGISTRAR"
        ? []
        : (parsed.data.scopedDepartmentIds ?? baseScope);

    hasCustomAccess = permissionsDiffer(
      effectiveLevel,
      effectivePerms,
      effectiveScope,
      baseLevel,
      basePerms,
      baseScope,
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

    const deptIdOk =
      !parsed.data.departmentId ||
      canAccessDepartment(ctx, parsed.data.departmentId, allDepts);
    const scopeOk =
      effectiveLevel !== "VC_REGISTRAR" &&
      effectiveScope.length > 0 &&
      effectiveScope.every((id) => canAccessDepartment(ctx, id, allDepts));

    if (!deptIdOk || !scopeOk) {
      return NextResponse.json(
        {
          error:
            "You can only invite staff into roles and departments within your assigned scope.",
        },
        { status: 403 },
      );
    }
  }

  const [created] = await db
    .insert(instituteInvitations)
    .values({
      instituteId: ctx.institute.id,
      departmentId: parsed.data.departmentId ?? null,
      roleId: role.id,
      roleName: role.name,
      hasCustomAccess,
      invitedEmail: parsed.data.invitedEmail.trim().toLowerCase(),
      designation: parsed.data.designation.trim(),
      accessLevel: effectiveLevel,
      permissions: effectivePerms,
      scopedDepartmentIds: effectiveScope,
      invitedByEmail: session.email,
      status: "PENDING",
    })
    .returning();

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "INVITE_SENT",
    entityType: "INVITATION",
    entityLabel: `${created.invitedEmail} (${created.designation})`,
    departmentId: effectiveScope[0] ?? parsed.data.departmentId ?? null,
    details: `Role: ${role.name}${hasCustomAccess ? " (custom)" : ""}`,
  });

  return NextResponse.json({ ok: true, invitation: created });
  }, { instituteId: ctx.institute.id });
}
