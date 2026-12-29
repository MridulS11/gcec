import { NextRequest, NextResponse } from "next/server";
import { revokeSessionsByEmail } from "@/lib/session-store";
import { readStepUpHeaders, verifyStepUpAuth } from "@/lib/step-up-auth";
import { and, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  a2aRoles,
  a2aStaffInvitations,
  a2aStaffMembers,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  a2aPermissionsDiffer,
  normalizeA2APermissions,
  recordA2AActivity,
  resolveA2AContext,
  A2A_FULL_PERMISSIONS,
} from "@/lib/a2a-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { formatZodError } from "@/lib/form-errors";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (
    !ctx.isSuperAdmin &&
    !ctx.permissions.staff.view &&
    !ctx.permissions.rolesAccess.view
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const typeParam = sp.get("type")?.toLowerCase() === "invitations"
    ? "invitations"
    : "members";
  const { page, pageSize, offset, pattern } = parsePaginationParams(sp, {
    defaultPageSize: 10,
  });

  if (typeParam === "invitations") {
    const whereClause = pattern
      ? or(
          ilike(a2aStaffInvitations.invitedEmail, pattern),
          ilike(a2aStaffInvitations.designation, pattern),
          ilike(a2aStaffInvitations.roleName, pattern),
          ilike(a2aStaffInvitations.status, pattern),
        )
      : undefined;

    const [[totalRow], rows] = await Promise.all([
      db.select({ total: count() }).from(a2aStaffInvitations).where(whereClause),
      db
        .select()
        .from(a2aStaffInvitations)
        .where(whereClause)
        .orderBy(desc(a2aStaffInvitations.createdAt), desc(a2aStaffInvitations.id))
        .limit(pageSize)
        .offset(offset),
    ]);

    return NextResponse.json({
      invitations: rows,
      pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
    });
  }

  const roleIdParam = sp.get("roleId");
  const deptIdParam = sp.get("departmentId");
  const conditions = [];

  if (pattern) {
    conditions.push(
      or(
        ilike(a2aStaffMembers.fullName, pattern),
        ilike(a2aStaffMembers.email, pattern),
        ilike(a2aStaffMembers.phone, pattern),
        ilike(a2aStaffMembers.staffCode, pattern),
        ilike(a2aStaffMembers.designation, pattern),
        ilike(a2aStaffMembers.roleName, pattern),
      ),
    );
  }

  if (roleIdParam && roleIdParam !== "ALL") {
    if (roleIdParam === "SUPER_ADMIN") {
      conditions.push(
        or(
          eq(a2aStaffMembers.isSuperAdmin, true),
          eq(a2aStaffMembers.accessLevel, "SUPER_ADMIN"),
        ),
      );
    } else if (roleIdParam === "NONE" || roleIdParam === "UNASSIGNED") {
      conditions.push(
        and(
          sql`${a2aStaffMembers.roleId} IS NULL`,
          eq(a2aStaffMembers.isSuperAdmin, false),
          sql`${a2aStaffMembers.accessLevel} <> 'SUPER_ADMIN'`,
        ),
      );
    } else {
      const numericPart = roleIdParam.startsWith("ROLE:")
        ? roleIdParam.slice(5)
        : roleIdParam;
      const parsedRoleId = Number.parseInt(numericPart, 10);
      if (Number.isFinite(parsedRoleId) && parsedRoleId > 0) {
        conditions.push(eq(a2aStaffMembers.roleId, parsedRoleId));
      }
    }
  }

  if (deptIdParam && deptIdParam !== "ALL") {
    if (deptIdParam === "ALL_DEPTS") {
      conditions.push(
        or(
          eq(a2aStaffMembers.accessLevel, "SUPER_ADMIN"),
          eq(a2aStaffMembers.isSuperAdmin, true),
          sql`jsonb_array_length(${a2aStaffMembers.scopedDepartmentIds}) = 0`,
        ),
      );
    } else {
      const numericDept = deptIdParam.startsWith("DEPT:")
        ? deptIdParam.slice(5)
        : deptIdParam;
      const parsedDeptId = Number.parseInt(numericDept, 10);
      if (Number.isFinite(parsedDeptId) && parsedDeptId > 0) {
        conditions.push(
          sql`${a2aStaffMembers.scopedDepartmentIds} @> ${JSON.stringify([parsedDeptId])}::jsonb`,
        );
      }
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(a2aStaffMembers).where(whereClause),
    db
      .select()
      .from(a2aStaffMembers)
      .where(whereClause)
      .orderBy(
        desc(a2aStaffMembers.isSuperAdmin),
        a2aStaffMembers.createdAt,
        a2aStaffMembers.id,
      )
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    staffMembers: rows,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
  });
}

const SectionPermSchema = z.object({
  view: z.boolean(),
  manage: z.boolean(),
});

const InviteSchema = z.object({
  invitedEmail: z.string().email(),
  designation: z.string().trim().min(2).max(80),
  roleId: z.number().int().positive("Please select a role for this invite"),
  addExtraAccess: z.boolean().default(false),
  accessLevel: z.literal("CUSTOM").optional(),
  permissions: z
    .object({
      students: SectionPermSchema,
      institutes: SectionPermSchema,
      scholarships: SectionPermSchema,
      staff: SectionPermSchema,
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
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (!ctx.isSuperAdmin && !ctx.permissions.staff.manage) {
    return NextResponse.json(
      { error: "You do not have permission to invite A2A staff." },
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
    .from(a2aRoles)
    .where(eq(a2aRoles.id, parsed.data.roleId))
    .limit(1);

  if (!role) {
    return NextResponse.json(
      { error: "Selected A2A role not found." },
      { status: 400 },
    );
  }

  if (role.accessLevel === "SUPER_ADMIN") {
    return NextResponse.json(
      {
        error:
          "Super-Admin privileges cannot be granted via invitation. They can only be transferred.",
      },
      { status: 403 },
    );
  }

  const baseLevel = "CUSTOM" as const;
  const basePerms = normalizeA2APermissions(baseLevel, role.permissions);
  const baseScope = Array.isArray(role.scopedDepartmentIds)
    ? (role.scopedDepartmentIds as unknown[]).filter(
        (id): id is number => typeof id === "number",
      )
    : [];

  let effectiveLevel: "CUSTOM" = baseLevel;
  let effectivePerms = basePerms;
  let effectiveScope = baseScope;
  let hasCustomAccess = false;

  if (parsed.data.addExtraAccess) {
    effectiveLevel = "CUSTOM";
    effectivePerms = normalizeA2APermissions(
      effectiveLevel,
      parsed.data.permissions ?? basePerms,
    );
    effectiveScope = parsed.data.scopedDepartmentIds ?? baseScope;

    hasCustomAccess = a2aPermissionsDiffer(
      effectiveLevel,
      effectivePerms,
      effectiveScope,
      baseLevel,
      basePerms,
      baseScope,
    );
  }

  const [created] = await db
    .insert(a2aStaffInvitations)
    .values({
      roleId: role.id,
      roleName: role.name,
      hasCustomAccess,
      invitedEmail: parsed.data.invitedEmail.trim().toLowerCase(),
      designation: parsed.data.designation,
      accessLevel: effectiveLevel,
      permissions: effectivePerms,
      scopedDepartmentIds: effectiveScope,
      invitedByEmail: session.email,
      status: "PENDING",
    })
    .returning();

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "A2A_INVITE_SENT",
    entityType: "INVITATION",
    entityLabel: `${created.invitedEmail} (${created.designation})`,
    departmentId: effectiveScope[0] ?? null,
    details: `Role: ${role.name}${hasCustomAccess ? " (custom)" : ""}`,
  });

  return NextResponse.json({ ok: true, invitation: created });
  });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (
    !ctx.isSuperAdmin &&
    !ctx.permissions.staff.manage &&
    !ctx.permissions.rolesAccess.manage
  ) {
    return NextResponse.json(
      { error: "You do not have permission to remove A2A staff." },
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

  const memberId = Number(req.nextUrl.searchParams.get("memberId"));
  if (!Number.isInteger(memberId) || memberId <= 0) {
    return NextResponse.json(
      { error: "Valid memberId is required." },
      { status: 400 },
    );
  }

  const [target] = await db
    .select()
    .from(a2aStaffMembers)
    .where(eq(a2aStaffMembers.id, memberId))
    .limit(1);

  if (!target) {
    return NextResponse.json(
      { error: "A2A staff member not found." },
      { status: 404 },
    );
  }

  const actorEmail = session.email.trim().toLowerCase();
  const targetEmail = target.email.trim().toLowerCase();

  if (target.isSuperAdmin || target.accessLevel === "SUPER_ADMIN") {
    return NextResponse.json(
      {
        error:
          "The current A2A Super-Admin cannot be removed. Transfer Super-Admin privileges to another staff member first.",
      },
      { status: 403 },
    );
  }

  if (targetEmail === actorEmail) {
    return NextResponse.json(
      { error: "You cannot remove yourself from the A2A portal." },
      { status: 400 },
    );
  }

  await db.delete(a2aStaffMembers).where(eq(a2aStaffMembers.id, target.id));
  await revokeSessionsByEmail(targetEmail, "A2A_STAFF");

  await db
    .update(a2aStaffInvitations)
    .set({ status: "REMOVED" })
    .where(
      and(
        eq(a2aStaffInvitations.invitedEmail, targetEmail),
        inArray(a2aStaffInvitations.status, ["ACCEPTED", "PENDING"]),
      ),
    );

  const scopedIds = Array.isArray(target.scopedDepartmentIds)
    ? (target.scopedDepartmentIds as unknown[]).filter(
        (id): id is number => typeof id === "number",
      )
    : [];

  await recordA2AActivity({
    actorEmail,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "A2A_STAFF_REMOVED",
    entityType: "STAFF",
    entityLabel: `${target.fullName || target.email}${target.staffCode ? ` (${target.staffCode})` : ""}`,
    departmentId: scopedIds[0] ?? null,
    details: `Removed ${target.email} (${target.designation}) from A2A staff`,
  });

  return NextResponse.json({ ok: true });
  });
}

const PatchA2AStaffSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("TRANSFER_SUPER_ADMIN"),
    targetMemberId: z.number().int().positive(),
    stepUpPassword: z.string().optional(),
    stepUpTotpCode: z.string().optional(),
  }),
  z.object({
    action: z.literal("REVOKE_SESSIONS"),
    targetMemberId: z.number().int().positive(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
    const ctx = await resolveA2AContext(session.email);
    if (!ctx.isAuthorized) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = PatchA2AStaffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        formatZodError(parsed.error, "Invalid request."),
        { status: 400 },
      );
    }

    // Force-logout a staff member's active sessions (#37)
    if (parsed.data.action === "REVOKE_SESSIONS") {
      if (!ctx.isSuperAdmin && !ctx.permissions.staff.manage) {
        return NextResponse.json(
          { error: "You do not have permission to revoke staff sessions." },
          { status: 403 },
        );
      }
      const [target] = await db
        .select()
        .from(a2aStaffMembers)
        .where(eq(a2aStaffMembers.id, parsed.data.targetMemberId))
        .limit(1);
      if (!target) {
        return NextResponse.json(
          { error: "A2A staff member not found." },
          { status: 404 },
        );
      }
      await revokeSessionsByEmail(target.email.trim().toLowerCase(), "A2A_STAFF");
      await recordA2AActivity({
        actorEmail: session.email,
        actorName: ctx.staff?.fullName ?? session.name,
        actorStaffCode: ctx.staff?.staffCode ?? null,
        action: "STAFF_SESSIONS_REVOKED",
        entityType: "STAFF",
        entityLabel: target.fullName || target.email,
        details: `Force-logged out all active A2A sessions for ${target.email}`,
      });
      return NextResponse.json({ ok: true });
    }

    if (!ctx.isSuperAdmin || ctx.accessLevel !== "SUPER_ADMIN") {
      return NextResponse.json(
        {
          error:
            "Only the current A2A Super-Admin can transfer Super-Admin privileges.",
        },
        { status: 403 },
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
    .from(a2aStaffMembers)
    .where(eq(a2aStaffMembers.id, parsed.data.targetMemberId))
    .limit(1);

  if (!target) {
    return NextResponse.json(
      { error: "A2A staff member not found." },
      { status: 404 },
    );
  }

  if (
    target.id === ctx.staff?.id ||
    target.isSuperAdmin ||
    target.accessLevel === "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      { error: "This staff member is already the A2A Super-Admin." },
      { status: 400 },
    );
  }

  const now = new Date();
  const nextEmail = target.email.trim().toLowerCase();

  await db.transaction(async (tx) => {
    // 1. Demote the outgoing A2A Super-Admin first so the partial unique index stays satisfied.
    await tx
      .update(a2aStaffMembers)
      .set({
        accessLevel: "CUSTOM",
        isSuperAdmin: false,
        roleId: null,
        roleName: "Senior A2A Officer",
        hasCustomAccess: false,
        permissions: A2A_FULL_PERMISSIONS,
        scopedDepartmentIds: [],
        updatedAt: now,
      })
      .where(
        or(
          eq(a2aStaffMembers.accessLevel, "SUPER_ADMIN"),
          eq(a2aStaffMembers.isSuperAdmin, true),
        ),
      );

    // 2. Promote the selected staff member to be the sole A2A Super-Admin.
    await tx
      .update(a2aStaffMembers)
      .set({
        accessLevel: "SUPER_ADMIN",
        isSuperAdmin: true,
        roleId: null,
        roleName: "A2A Super-Admin",
        hasCustomAccess: false,
        permissions: A2A_FULL_PERMISSIONS,
        scopedDepartmentIds: [],
        updatedAt: now,
      })
      .where(eq(a2aStaffMembers.id, target.id));
  });

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "SUPER_ADMIN_TRANSFERRED",
    entityType: "STAFF",
    entityLabel: `${target.fullName || target.email}${target.staffCode ? ` (${target.staffCode})` : ""}`,
    departmentId: null,
    details: `Transferred A2A Super-Admin from ${session.email} to ${nextEmail}`,
  });

  return NextResponse.json({
    ok: true,
    newSuperAdminEmail: nextEmail,
    newSuperAdminMemberId: target.id,
  });
  });
}
