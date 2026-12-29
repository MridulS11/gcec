import { NextRequest, NextResponse } from "next/server";
import { toNumberArray } from "@/lib/rbac-utils";
import { and, asc, count, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  a2aRoles,
  a2aStaffInvitations,
  a2aStaffMembers,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { readStepUpHeaders, verifyStepUpAuth } from "@/lib/step-up-auth";
import {
  a2aPermissionsDiffer,
  normalizeA2APermissions,
  recordA2AActivity,
  resolveA2AContext,
} from "@/lib/a2a-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { formatZodError } from "@/lib/form-errors";

const SectionPermSchema = z.object({
  view: z.boolean(),
  manage: z.boolean(),
});

const A2APermissionsSchema = z.object({
  students: SectionPermSchema,
  institutes: SectionPermSchema,
  scholarships: SectionPermSchema,
  staff: SectionPermSchema,
  rolesAccess: SectionPermSchema,
  activity: SectionPermSchema.extend({
    showSensitive: z.boolean().optional(),
  }).optional(),
  sessions: SectionPermSchema.optional(),
});

const CreateRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).optional(),
  accessLevel: z.literal("CUSTOM"),
  permissions: A2APermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
});

const UpdateMemberAccessSchema = z.object({
  memberId: z.number().int().positive(),
  roleId: z.number().int().positive().nullable().optional(),
  accessLevel: z.literal("CUSTOM"),
  designation: z.string().trim().min(2).max(80).optional(),
  permissions: A2APermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
  hasExtraAccess: z.boolean().optional(),
});

const UpdateInviteAccessSchema = z.object({
  invitationId: z.number().int().positive(),
  roleId: z.number().int().positive().nullable().optional(),
  accessLevel: z.literal("CUSTOM"),
  designation: z.string().trim().min(2).max(80).optional(),
  permissions: A2APermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
  hasExtraAccess: z.boolean().optional(),
});

const UpdateRoleDefSchema = z.object({
  roleId: z.number().int().positive(),
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  accessLevel: z.literal("CUSTOM"),
  permissions: A2APermissionsSchema,
  scopedDepartmentIds: z.array(z.number().int().positive()),
});

// Keep Member & Invitation schemas BEFORE UpdateRoleDefSchema so roleId does not shadow them
const PatchSchema = z.union([
  UpdateMemberAccessSchema,
  UpdateInviteAccessSchema,
  UpdateRoleDefSchema,
]);

function canManageA2ARoles(
  ctx: Awaited<ReturnType<typeof resolveA2AContext>>,
): boolean {
  return ctx.isSuperAdmin || ctx.permissions.rolesAccess.manage;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (
    !ctx.isAuthorized ||
    (!ctx.isSuperAdmin &&
      !ctx.permissions.rolesAccess.view &&
      !ctx.permissions.staff.view)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { page, pageSize, offset, pattern, isPaginated } =
    parsePaginationParams(req.nextUrl.searchParams, { defaultPageSize: 10 });

  if (!isPaginated) {
    const roles = await db
      .select()
      .from(a2aRoles)
      .orderBy(asc(a2aRoles.createdAt), asc(a2aRoles.id));

    return NextResponse.json({ roles });
  }

  const whereClause = pattern
    ? or(
        ilike(a2aRoles.name, pattern),
        ilike(a2aRoles.description, pattern),
        ilike(a2aRoles.accessLevel, pattern),
      )
    : undefined;

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(a2aRoles).where(whereClause),
    db
      .select()
      .from(a2aRoles)
      .where(whereClause)
      .orderBy(asc(a2aRoles.createdAt), asc(a2aRoles.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  const total = Number(totalRow?.total ?? 0);
  return NextResponse.json({
    roles: rows,
    pagination: buildPaginationMeta(page, pageSize, total),
  });
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (!canManageA2ARoles(ctx)) {
    return NextResponse.json(
      { error: "You do not have permission to create A2A roles." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid role payload"),
      { status: 400 },
    );
  }

  const normalizedPerms = normalizeA2APermissions(
    "CUSTOM",
    parsed.data.permissions,
  );
  const scopedIds = parsed.data.scopedDepartmentIds;

  try {
    const [created] = await db
      .insert(a2aRoles)
      .values({
        name: parsed.data.name,
        description: parsed.data.description || null,
        accessLevel: parsed.data.accessLevel,
        permissions: normalizedPerms,
        scopedDepartmentIds: scopedIds,
      })
      .returning();

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "A2A_ROLE_CREATED",
      entityType: "ROLE",
      entityLabel: created.name,
      departmentId: scopedIds[0] ?? null,
      details: `Access: ${created.accessLevel}`,
    });

    return NextResponse.json({ ok: true, role: created });
  } catch (err) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "An A2A role with this name already exists." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Failed to create A2A role." },
      { status: 500 },
    );
  }
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (!canManageA2ARoles(ctx)) {
    return NextResponse.json(
      { error: "You do not have permission to update A2A roles & access." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid update payload"),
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

  async function resolveRoleAssignment(
    roleId: number | null | undefined,
    requestedLevel: string,
    requestedPerms: z.infer<typeof A2APermissionsSchema>,
    requestedScope: number[],
    hasExtraAccess?: boolean,
  ) {
    if (!roleId) {
      const normalized = normalizeA2APermissions("CUSTOM", requestedPerms);
      return {
        roleId: null as number | null,
        roleName: null as string | null,
        hasCustomAccess: false,
        accessLevel: "CUSTOM" as const,
        permissions: normalized,
        scopedDepartmentIds: requestedScope,
      };
    }

    const [role] = await db
      .select()
      .from(a2aRoles)
      .where(eq(a2aRoles.id, roleId))
      .limit(1);

    if (!role) return null;

    const baseLevel = "CUSTOM" as const;
    const basePerms = normalizeA2APermissions(baseLevel, role.permissions);
    const baseScope = toNumberArray(role.scopedDepartmentIds);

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

    const effectivePerms = normalizeA2APermissions("CUSTOM", requestedPerms);
    const effectiveScope = requestedScope;
    const differs = a2aPermissionsDiffer(
      "CUSTOM",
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
      accessLevel: requestedLevel,
      permissions: effectivePerms,
      scopedDepartmentIds: effectiveScope,
    };
  }

  // 1. Update Staff Member
  if ("memberId" in parsed.data) {
    const [target] = await db
      .select()
      .from(a2aStaffMembers)
      .where(eq(a2aStaffMembers.id, parsed.data.memberId))
      .limit(1);

    if (!target) {
      return NextResponse.json(
        { error: "A2A staff member not found." },
        { status: 404 },
      );
    }

    if (target.isSuperAdmin || target.accessLevel === "SUPER_ADMIN") {
      return NextResponse.json(
        {
          error:
            "A2A Super-Admin privileges cannot be edited directly. Use Transfer Super-Admin instead.",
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
        { error: "Selected A2A role not found." },
        { status: 400 },
      );
    }

    const [updated] = await db
      .update(a2aStaffMembers)
      .set({
        roleId: resolved.roleId,
        roleName: resolved.roleName,
        hasCustomAccess: resolved.hasCustomAccess,
        accessLevel: "CUSTOM",
        isSuperAdmin: false,
        designation: parsed.data.designation || target.designation,
        permissions: resolved.permissions,
        scopedDepartmentIds: resolved.scopedDepartmentIds,
        updatedAt: new Date(),
      })
      .where(eq(a2aStaffMembers.id, target.id))
      .returning();

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "A2A_STAFF_ROLE_UPDATED",
      entityType: "STAFF",
      entityLabel: `${updated.fullName || updated.email}${updated.staffCode ? ` (${updated.staffCode})` : ""}`,
      departmentId: resolved.scopedDepartmentIds[0] ?? null,
      details: resolved.roleName
        ? `Assigned role: ${resolved.roleName}${resolved.hasCustomAccess ? " (custom)" : ""}`
        : `Updated access (${resolved.accessLevel})`,
    });

    return NextResponse.json({ ok: true, member: updated });
  }

  // 2. Update Pending Invitation
  if ("invitationId" in parsed.data) {
    const [targetInv] = await db
      .select()
      .from(a2aStaffInvitations)
      .where(eq(a2aStaffInvitations.id, parsed.data.invitationId))
      .limit(1);

    if (!targetInv) {
      return NextResponse.json(
        { error: "Invitation not found." },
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
        { error: "Selected A2A role not found." },
        { status: 400 },
      );
    }

    const [updatedInv] = await db
      .update(a2aStaffInvitations)
      .set({
        roleId: resolved.roleId,
        roleName: resolved.roleName,
        hasCustomAccess: resolved.hasCustomAccess,
        accessLevel: resolved.accessLevel,
        designation: parsed.data.designation || targetInv.designation,
        permissions: resolved.permissions,
        scopedDepartmentIds: resolved.scopedDepartmentIds,
      })
      .where(eq(a2aStaffInvitations.id, targetInv.id))
      .returning();

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "A2A_INVITE_ROLE_UPDATED",
      entityType: "INVITATION",
      entityLabel: `${updatedInv.invitedEmail} (${updatedInv.designation})`,
      departmentId: resolved.scopedDepartmentIds[0] ?? null,
      details: resolved.roleName
        ? `Assigned role: ${resolved.roleName}${resolved.hasCustomAccess ? " (custom)" : ""}`
        : `Updated access (${resolved.accessLevel})`,
    });

    return NextResponse.json({ ok: true, invitation: updatedInv });
  }

  // 3. Update Role Definition & Sync Non-Custom Linked Staff/Pending Invites
  if ("roleId" in parsed.data) {
    const [existingRole] = await db
      .select()
      .from(a2aRoles)
      .where(eq(a2aRoles.id, parsed.data.roleId))
      .limit(1);

    if (!existingRole) {
      return NextResponse.json(
        { error: "A2A role not found." },
        { status: 404 },
      );
    }

    if (existingRole.accessLevel === "SUPER_ADMIN") {
      return NextResponse.json(
        {
          error:
            "The A2A Super-Admin role cannot be edited. Super-Admin privileges can only be transferred.",
        },
        { status: 403 },
      );
    }

    const nextName = parsed.data.name || existingRole.name;
    const nextDescription =
      parsed.data.description !== undefined
        ? parsed.data.description || null
        : existingRole.description;
    const normalizedPerms = normalizeA2APermissions(
      "CUSTOM",
      parsed.data.permissions,
    );
    const scopedIds = parsed.data.scopedDepartmentIds;

    try {
      const updatedRole = await db.transaction(async (tx) => {
        const [roleRow] = await tx
          .update(a2aRoles)
          .set({
            name: nextName,
            description: nextDescription,
            accessLevel: "CUSTOM",
            permissions: normalizedPerms,
            scopedDepartmentIds: scopedIds,
            updatedAt: new Date(),
          })
          .where(eq(a2aRoles.id, existingRole.id))
          .returning();

        await tx
          .update(a2aStaffMembers)
          .set({
            roleName: nextName,
            accessLevel: "CUSTOM",
            isSuperAdmin: false,
            permissions: normalizedPerms,
            scopedDepartmentIds: scopedIds,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(a2aStaffMembers.roleId, existingRole.id),
              eq(a2aStaffMembers.hasCustomAccess, false),
            ),
          );

        await tx
          .update(a2aStaffMembers)
          .set({ roleName: nextName, updatedAt: new Date() })
          .where(
            and(
              eq(a2aStaffMembers.roleId, existingRole.id),
              eq(a2aStaffMembers.hasCustomAccess, true),
            ),
          );

        await tx
          .update(a2aStaffInvitations)
          .set({
            roleName: nextName,
            accessLevel: "CUSTOM",
            permissions: normalizedPerms,
            scopedDepartmentIds: scopedIds,
          })
          .where(
            and(
              eq(a2aStaffInvitations.roleId, existingRole.id),
              eq(a2aStaffInvitations.status, "PENDING"),
              eq(a2aStaffInvitations.hasCustomAccess, false),
            ),
          );

        await tx
          .update(a2aStaffInvitations)
          .set({ roleName: nextName })
          .where(
            and(
              eq(a2aStaffInvitations.roleId, existingRole.id),
              eq(a2aStaffInvitations.status, "PENDING"),
              eq(a2aStaffInvitations.hasCustomAccess, true),
            ),
          );

        return roleRow;
      });

      await recordA2AActivity({
        actorEmail: session.email,
        actorName: ctx.staff?.fullName ?? session.name,
        actorStaffCode: ctx.staff?.staffCode ?? null,
        action: "A2A_ROLE_UPDATED",
        entityType: "ROLE",
        entityLabel: updatedRole.name,
        departmentId: scopedIds[0] ?? null,
        details: `Updated A2A role (${updatedRole.accessLevel})`,
      });

      return NextResponse.json({ ok: true, role: updatedRole });
    } catch (err) {
      const pgCode =
        (err as { code?: string; cause?: { code?: string } })?.code ??
        (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === "23505") {
        return NextResponse.json(
          { error: "An A2A role with this name already exists." },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { error: "Failed to update A2A role." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (!canManageA2ARoles(ctx)) {
    return NextResponse.json(
      { error: "You do not have permission to delete A2A roles." },
      { status: 403 },
    );
  }

  const roleId = Number(req.nextUrl.searchParams.get("roleId"));
  if (!Number.isInteger(roleId) || roleId <= 0) {
    return NextResponse.json(
      { error: "Valid roleId is required." },
      { status: 400 },
    );
  }

  const [deleted] = await db
    .delete(a2aRoles)
    .where(eq(a2aRoles.id, roleId))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Role not found." }, { status: 404 });
  }

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "A2A_ROLE_DELETED",
    entityType: "ROLE",
    entityLabel: deleted.name,
    departmentId: null,
    details: "Deleted A2A role",
  });

  return NextResponse.json({ ok: true });
  });
}
