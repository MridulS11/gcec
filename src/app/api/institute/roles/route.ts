import { NextRequest, NextResponse } from "next/server";
import { toNumberArray } from "@/lib/rbac-utils";
import { and, asc, count, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  instituteDepartments,
  instituteInvitations,
  instituteMembers,
  instituteRoles,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { readStepUpHeaders, verifyStepUpAuth } from "@/lib/step-up-auth";
import {
  canAccessDepartment,
  extractDepartmentIds,
  getAccessibleDepartmentIds,
  isDepartmentScoped,
  isScopedTargetWithinAccess,
  normalizePermissions,
  permissionsDiffer,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

const SectionPermSchema = z.object({
  view: z.boolean(),
  manage: z.boolean(),
});

const PermissionsSchema = z.object({
  departments: SectionPermSchema,
  courses: SectionPermSchema,
  members: SectionPermSchema,
  referredStudents: SectionPermSchema,
  rolesAccess: SectionPermSchema,
  activity: SectionPermSchema.extend({
    showSensitive: z.boolean().optional(),
  }).optional(),
  sessions: SectionPermSchema.optional(),
});

const CreateRoleSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(240).optional(),
  accessLevel: z.enum(["VC_REGISTRAR", "CUSTOM"]),
  permissions: PermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
});

const UpdateRoleDefinitionSchema = z.object({
  roleId: z.number().int().positive(),
  name: z.string().min(2).max(80).optional(),
  description: z.string().max(240).optional(),
  accessLevel: z.enum(["VC_REGISTRAR", "CUSTOM"]),
  permissions: PermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
});

const UpdateMemberAccessSchema = z.object({
  memberId: z.number().int().positive(),
  roleId: z.number().int().positive().nullable().optional(),
  accessLevel: z.enum(["VC_REGISTRAR", "CUSTOM"]),
  designation: z.string().min(2).max(80).optional(),
  permissions: PermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
  hasExtraAccess: z.boolean().optional(),
});

const UpdateInvitationAccessSchema = z.object({
  invitationId: z.number().int().positive(),
  roleId: z.number().int().positive().nullable().optional(),
  accessLevel: z.enum(["VC_REGISTRAR", "CUSTOM"]),
  designation: z.string().min(2).max(80).optional(),
  permissions: PermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
  hasExtraAccess: z.boolean().optional(),
});

const PatchSchema = z.union([
  UpdateMemberAccessSchema,
  UpdateInvitationAccessSchema,
  UpdateRoleDefinitionSchema,
]);

function canManageRoles(
  ctx: NonNullable<Awaited<ReturnType<typeof resolveInstituteContext>>>,
): boolean {
  return (
    ctx.isSuperAdmin ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.permissions.rolesAccess.manage
  );
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({ roles: [] });
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.rolesAccess.view && !ctx.permissions.members.view) {
    return NextResponse.json(
      { error: "You do not have permission to view institute roles." },
      { status: 403 },
    );
  }

  const { page, pageSize, offset, pattern, isPaginated } =
    parsePaginationParams(req.nextUrl.searchParams, { defaultPageSize: 10 });

  const conditions: SQL[] = [eq(instituteRoles.instituteId, ctx.institute.id)];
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
      return isPaginated
        ? NextResponse.json({
            roles: [],
            pagination: buildPaginationMeta(1, pageSize, 0),
          })
        : NextResponse.json({ roles: [] });
    }

    conditions.push(eq(instituteRoles.accessLevel, "CUSTOM"));
    const overlapCond = or(
      ...accessibleDeptIds.map(
        (id) =>
          sql`${instituteRoles.scopedDepartmentIds} @> ${JSON.stringify([id])}::jsonb`,
      ),
    );
    if (overlapCond) conditions.push(overlapCond);
  }

  if (!isPaginated) {
    const roles = await db
      .select()
      .from(instituteRoles)
      .where(and(...conditions))
      .orderBy(asc(instituteRoles.createdAt), asc(instituteRoles.id));

    return NextResponse.json({ roles });
  }

  if (pattern) {
    const searchCond = or(
      ilike(instituteRoles.name, pattern),
      ilike(instituteRoles.description, pattern),
      ilike(instituteRoles.accessLevel, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }
  const whereClause = and(...conditions);

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(instituteRoles).where(whereClause),
    db
      .select()
      .from(instituteRoles)
      .where(whereClause)
      .orderBy(asc(instituteRoles.createdAt), asc(instituteRoles.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    roles: rows,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
  }, { instituteId: ctx.institute.id });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to create roles." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!canManageRoles(ctx)) {
    return NextResponse.json(
      { error: "You do not have permission to create roles." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid role payload" },
      { status: 400 },
    );
  }

  const normalizedPerms = normalizePermissions(
    parsed.data.accessLevel,
    parsed.data.permissions,
  );
  const scopedIds =
    parsed.data.accessLevel === "VC_REGISTRAR"
      ? []
      : parsed.data.scopedDepartmentIds;

  if (isDepartmentScoped(ctx)) {
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    if (
      parsed.data.accessLevel === "VC_REGISTRAR" ||
      scopedIds.length === 0 ||
      !scopedIds.every((id) => canAccessDepartment(ctx, id, allDepts))
    ) {
      return NextResponse.json(
        {
          error:
            "You can only create department-scoped roles within your assigned department.",
        },
        { status: 403 },
      );
    }
  }

  try {
    const [created] = await db
      .insert(instituteRoles)
      .values({
        instituteId: ctx.institute.id,
        name: parsed.data.name.trim(),
        description: parsed.data.description?.trim() || null,
        accessLevel: parsed.data.accessLevel,
        permissions: normalizedPerms,
        scopedDepartmentIds: scopedIds,
      })
      .returning();

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: session.email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: "ROLE_CREATED",
      entityType: "ROLE",
      entityLabel: created.name,
      departmentId: scopedIds[0] ?? null,
      details: `Access: ${created.accessLevel}`,
    });

    return NextResponse.json({ ok: true, role: created });
  } catch (err) {
    const code = (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      return NextResponse.json(
        { error: "A role with this name already exists in your institute." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Failed to create role." },
      { status: 500 },
    );
  }
  }, { instituteId: ctx.institute.id });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to manage roles." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!canManageRoles(ctx)) {
    return NextResponse.json(
      { error: "You do not have permission to update Roles & Access." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message || "Invalid role update payload",
      },
      { status: 400 },
    );
  }

  const rawBody = (body ?? {}) as Record<string, unknown>;
  const headerStepUp = readStepUpHeaders(req.headers);
  const stepUp = await verifyStepUpAuth({
    session,
    currentPassword:
      (typeof rawBody.stepUpPassword === "string"
        ? rawBody.stepUpPassword
        : null) ?? headerStepUp.currentPassword,
    currentTotpCode:
      (typeof rawBody.stepUpTotpCode === "string"
        ? rawBody.stepUpTotpCode
        : null) ?? headerStepUp.currentTotpCode,
  });
  if (!stepUp.ok) {
    return NextResponse.json(
      { error: stepUp.error, stepUpRequired: true },
      { status: 403 },
    );
  }

  // 1. Update a reusable Role definition and sync linked members/pending invites
  if ("roleId" in parsed.data && !("memberId" in parsed.data) && !("invitationId" in parsed.data)) {
    const [existingRole] = await db
      .select()
      .from(instituteRoles)
      .where(
        and(
          eq(instituteRoles.id, parsed.data.roleId),
          eq(instituteRoles.instituteId, ctx.institute.id),
        ),
      )
      .limit(1);

    if (!existingRole) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    const nextName = parsed.data.name?.trim() || existingRole.name;
    const normalizedPerms = normalizePermissions(
      parsed.data.accessLevel,
      parsed.data.permissions,
    );
    const scopedIds =
      parsed.data.accessLevel === "VC_REGISTRAR"
        ? []
        : parsed.data.scopedDepartmentIds;

    if (isDepartmentScoped(ctx)) {
      const allDepts = await db
        .select({
          id: instituteDepartments.id,
          parentDepartmentId: instituteDepartments.parentDepartmentId,
        })
        .from(instituteDepartments)
        .where(eq(instituteDepartments.instituteId, ctx.institute.id));

      const existingOk = isScopedTargetWithinAccess(
        ctx,
        existingRole.accessLevel,
        extractDepartmentIds(existingRole.scopedDepartmentIds),
        allDepts,
      );
      const nextOk = isScopedTargetWithinAccess(
        ctx,
        parsed.data.accessLevel,
        scopedIds,
        allDepts,
      );
      if (!existingOk || !nextOk) {
        return NextResponse.json(
          {
            error:
              "You can only manage department-scoped roles within your assigned department.",
          },
          { status: 403 },
        );
      }
    }

    try {
      const [updatedRole] = await db
        .update(instituteRoles)
        .set({
          name: nextName,
          description:
            parsed.data.description !== undefined
              ? parsed.data.description.trim() || null
              : existingRole.description,
          accessLevel: parsed.data.accessLevel,
          permissions: normalizedPerms,
          scopedDepartmentIds: scopedIds,
          updatedAt: new Date(),
        })
        .where(eq(instituteRoles.id, existingRole.id))
        .returning();

      // Sync standard (non-custom) members attached to this role
      await db
        .update(instituteMembers)
        .set({
          roleName: nextName,
          accessLevel: parsed.data.accessLevel,
          permissions: normalizedPerms,
          scopedDepartmentIds: scopedIds,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(instituteMembers.instituteId, ctx.institute.id),
            eq(instituteMembers.roleId, existingRole.id),
            eq(instituteMembers.hasCustomAccess, false),
          ),
        );

      // Update roleName on customized members while keeping their custom extra access
      await db
        .update(instituteMembers)
        .set({
          roleName: nextName,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(instituteMembers.instituteId, ctx.institute.id),
            eq(instituteMembers.roleId, existingRole.id),
            eq(instituteMembers.hasCustomAccess, true),
          ),
        );

      // Sync PENDING invitations attached to this role
      await db
        .update(instituteInvitations)
        .set({
          roleName: nextName,
          accessLevel: parsed.data.accessLevel,
          permissions: normalizedPerms,
          scopedDepartmentIds: scopedIds,
        })
        .where(
          and(
            eq(instituteInvitations.instituteId, ctx.institute.id),
            eq(instituteInvitations.roleId, existingRole.id),
            eq(instituteInvitations.status, "PENDING"),
            eq(instituteInvitations.hasCustomAccess, false),
          ),
        );

      await db
        .update(instituteInvitations)
        .set({
          roleName: nextName,
        })
        .where(
          and(
            eq(instituteInvitations.instituteId, ctx.institute.id),
            eq(instituteInvitations.roleId, existingRole.id),
            eq(instituteInvitations.status, "PENDING"),
            eq(instituteInvitations.hasCustomAccess, true),
          ),
        );

      await recordInstituteActivity({
        instituteId: ctx.institute.id,
        actorEmail: session.email,
        actorName: ctx.member?.fullName ?? session.name,
        actorMemberCode: ctx.member?.memberCode ?? null,
        action: "ROLE_UPDATED",
        entityType: "ROLE",
        entityLabel: updatedRole.name,
        departmentId: scopedIds[0] ?? null,
        details: `Updated role configuration (${updatedRole.accessLevel})`,
      });

      return NextResponse.json({ ok: true, role: updatedRole });
    } catch (err) {
      const code = (err as { code?: string; cause?: { code?: string } })?.code ??
        (err as { cause?: { code?: string } })?.cause?.code;
      if (code === "23505") {
        return NextResponse.json(
          { error: "A role with this name already exists." },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { error: "Failed to update role." },
        { status: 500 },
      );
    }
  }

  // Helper to resolve optional roleId + hasCustomAccess for member/invitation assignment
  async function resolveRoleAssignment(
    roleId: number | null | undefined,
    requestedLevel: string,
    requestedPerms: z.infer<typeof PermissionsSchema>,
    requestedScope: number[],
    hasExtraAccess?: boolean,
  ) {
    if (!roleId) {
      const safeLevel = requestedLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM";
      const normalized = normalizePermissions(safeLevel, requestedPerms);
      const scoped = safeLevel === "VC_REGISTRAR" ? [] : requestedScope;
      return {
        roleId: null as number | null,
        roleName: null as string | null,
        hasCustomAccess: false,
        accessLevel: safeLevel,
        permissions: normalized,
        scopedDepartmentIds: scoped,
      };
    }

    const [role] = await db
      .select()
      .from(instituteRoles)
      .where(
        and(
          eq(instituteRoles.id, roleId),
          eq(instituteRoles.instituteId, ctx!.institute.id),
        ),
      )
      .limit(1);

    if (!role) {
      return null;
    }

    const baseLevel = role.accessLevel;
    const basePerms = normalizePermissions(baseLevel, role.permissions);
    const baseScope =
      baseLevel === "VC_REGISTRAR" ? [] : toNumberArray(role.scopedDepartmentIds);

    if (!hasExtraAccess) {
      return {
        roleId: role.id,
        roleName: role.name,
        hasCustomAccess: false,
        accessLevel: baseLevel,
        permissions: basePerms,
        scopedDepartmentIds: baseScope,
      };
    }

    const safeLevel = requestedLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM";
    const effectivePerms = normalizePermissions(safeLevel, requestedPerms);
    const effectiveScope = safeLevel === "VC_REGISTRAR" ? [] : requestedScope;
    const differs = permissionsDiffer(
      safeLevel,
      effectivePerms,
      effectiveScope,
      baseLevel,
      basePerms,
      baseScope,
    );

    return {
      roleId: role.id,
      roleName: role.name,
      hasCustomAccess: differs,
      accessLevel: safeLevel,
      permissions: effectivePerms,
      scopedDepartmentIds: effectiveScope,
    };
  }

  // 2. Update a Pending Invitation
  if ("invitationId" in parsed.data) {
    const [targetInv] = await db
      .select()
      .from(instituteInvitations)
      .where(
        and(
          eq(instituteInvitations.id, parsed.data.invitationId),
          eq(instituteInvitations.instituteId, ctx.institute.id),
        ),
      )
      .limit(1);

    if (!targetInv) {
      return NextResponse.json(
        { error: "Invitation not found" },
        { status: 404 },
      );
    }

    const resolved = await resolveRoleAssignment(
      parsed.data.roleId,
      parsed.data.accessLevel,
      parsed.data.permissions,
      parsed.data.scopedDepartmentIds,
      parsed.data.hasExtraAccess,
    );

    if (!resolved) {
      return NextResponse.json(
        { error: "Selected role was not found for this institute." },
        { status: 400 },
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

      const existingOk = isScopedTargetWithinAccess(
        ctx,
        targetInv.accessLevel,
        extractDepartmentIds(targetInv.scopedDepartmentIds),
        allDepts,
      );
      const nextOk = isScopedTargetWithinAccess(
        ctx,
        resolved.accessLevel,
        resolved.scopedDepartmentIds,
        allDepts,
      );
      if (!existingOk || !nextOk) {
        return NextResponse.json(
          {
            error:
              "You can only manage invitations within your assigned department scope.",
          },
          { status: 403 },
        );
      }
    }

    const [updatedInv] = await db
      .update(instituteInvitations)
      .set({
        roleId: resolved.roleId,
        roleName: resolved.roleName,
        hasCustomAccess: resolved.hasCustomAccess,
        accessLevel: resolved.accessLevel,
        designation:
          parsed.data.designation?.trim() || targetInv.designation,
        permissions: resolved.permissions,
        scopedDepartmentIds: resolved.scopedDepartmentIds,
      })
      .where(eq(instituteInvitations.id, targetInv.id))
      .returning();

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: session.email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: "INVITE_ROLE_UPDATED",
      entityType: "INVITATION",
      entityLabel: `${updatedInv.invitedEmail} (${updatedInv.designation})`,
      departmentId: resolved.scopedDepartmentIds[0] ?? targetInv.departmentId ?? null,
      details: resolved.roleName
        ? `Assigned role: ${resolved.roleName}${resolved.hasCustomAccess ? " (custom)" : ""}`
        : `Updated access (${resolved.accessLevel})`,
    });

    return NextResponse.json({ ok: true, invitation: updatedInv });
  }

  // 3. Update an Institute Member (Super-Admin privileges can only be transferred, never edited directly)
  if ("memberId" in parsed.data) {
    const [target] = await db
      .select()
      .from(instituteMembers)
      .where(
        and(
          eq(instituteMembers.id, parsed.data.memberId),
          eq(instituteMembers.instituteId, ctx.institute.id),
        ),
      )
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    if (target.accessLevel === "SUPER_ADMIN") {
      return NextResponse.json(
        {
          error:
            "Super-Admin privileges cannot be edited directly. Use Transfer Super-Admin instead.",
        },
        { status: 403 },
      );
    }

    const resolved = await resolveRoleAssignment(
      parsed.data.roleId,
      parsed.data.accessLevel,
      parsed.data.permissions,
      parsed.data.scopedDepartmentIds,
      parsed.data.hasExtraAccess,
    );

    if (!resolved) {
      return NextResponse.json(
        { error: "Selected role was not found for this institute." },
        { status: 400 },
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

      const existingOk = isScopedTargetWithinAccess(
        ctx,
        target.accessLevel,
        extractDepartmentIds(target.scopedDepartmentIds),
        allDepts,
      );
      const nextOk = isScopedTargetWithinAccess(
        ctx,
        resolved.accessLevel,
        resolved.scopedDepartmentIds,
        allDepts,
      );
      if (!existingOk || !nextOk) {
        return NextResponse.json(
          {
            error:
              "You can only manage member access within your assigned department scope.",
          },
          { status: 403 },
        );
      }
    }

    const [updated] = await db
      .update(instituteMembers)
      .set({
        roleId: resolved.roleId,
        roleName: resolved.roleName,
        hasCustomAccess: resolved.hasCustomAccess,
        accessLevel: resolved.accessLevel,
        designation: parsed.data.designation?.trim() || target.designation,
        permissions: resolved.permissions,
        scopedDepartmentIds: resolved.scopedDepartmentIds,
        updatedAt: new Date(),
      })
      .where(eq(instituteMembers.id, target.id))
      .returning();

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: session.email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: "MEMBER_ROLE_UPDATED",
      entityType: "MEMBER",
      entityLabel: `${updated.fullName || updated.email}${updated.memberCode ? ` (${updated.memberCode})` : ""}`,
      departmentId: resolved.scopedDepartmentIds[0] ?? null,
      details: resolved.roleName
        ? `Assigned role: ${resolved.roleName}${resolved.hasCustomAccess ? " (custom)" : ""}`
        : `Updated access (${resolved.accessLevel})`,
    });

    return NextResponse.json({ ok: true, member: updated });
  }

  return NextResponse.json({ error: "Invalid request" }, { status: 400 });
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
      { error: "Institute must be validated to delete roles." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!canManageRoles(ctx)) {
    return NextResponse.json(
      { error: "You do not have permission to delete roles." },
      { status: 403 },
    );
  }

  const queryRoleId = Number(req.nextUrl.searchParams.get("roleId"));
  let roleId = Number.isInteger(queryRoleId) && queryRoleId > 0 ? queryRoleId : 0;

  if (!roleId) {
    const body = await req.json().catch(() => null);
    if (body && typeof body.roleId === "number" && body.roleId > 0) {
      roleId = body.roleId;
    }
  }

  if (!roleId) {
    return NextResponse.json(
      { error: "Valid roleId is required." },
      { status: 400 },
    );
  }

  const [targetRole] = await db
    .select()
    .from(instituteRoles)
    .where(
      and(
        eq(instituteRoles.id, roleId),
        eq(instituteRoles.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!targetRole) {
    return NextResponse.json({ error: "Role not found." }, { status: 404 });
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
        targetRole.accessLevel,
        extractDepartmentIds(targetRole.scopedDepartmentIds),
        allDepts,
      )
    ) {
      return NextResponse.json(
        {
          error:
            "You can only delete department-scoped roles within your assigned department.",
        },
        { status: 403 },
      );
    }
  }

  const [deleted] = await db
    .delete(instituteRoles)
    .where(
      and(
        eq(instituteRoles.id, targetRole.id),
        eq(instituteRoles.instituteId, ctx.institute.id),
      ),
    )
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Role not found." }, { status: 404 });
  }

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "ROLE_DELETED",
    entityType: "ROLE",
    entityLabel: deleted.name,
    departmentId: null,
    details: "Deleted institute role definition",
  });

  return NextResponse.json({ ok: true });
  }, { instituteId: ctx.institute.id });
}
