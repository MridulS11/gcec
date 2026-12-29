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
  instituteJoinRequests,
  instituteMembers,
  instituteRoles,
  institutes,
  users,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  FULL_PERMISSIONS,
  canAccessDepartment,
  extractDepartmentIds,
  generateNextMemberCode,
  getAccessibleDepartmentIds,
  isDepartmentScoped,
  normalizePermissions,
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

  const email = session.email.trim().toLowerCase();

  if (req.nextUrl.searchParams.get("mine") === "1") {
    const myRows = await db
      .select({
        id: instituteJoinRequests.id,
        instituteId: instituteJoinRequests.instituteId,
        instituteName: institutes.name,
        instituteCode: institutes.instituteCode,
        applicantEmail: instituteJoinRequests.applicantEmail,
        applicantName: instituteJoinRequests.applicantName,
        status: instituteJoinRequests.status,
        assignedDepartmentId: instituteJoinRequests.assignedDepartmentId,
        assignedDepartmentName: instituteDepartments.name,
        assignedRoleId: instituteJoinRequests.assignedRoleId,
        assignedRoleName: instituteJoinRequests.assignedRoleName,
        respondedAt: instituteJoinRequests.respondedAt,
        createdAt: instituteJoinRequests.createdAt,
      })
      .from(instituteJoinRequests)
      .innerJoin(institutes, eq(instituteJoinRequests.instituteId, institutes.id))
      .leftJoin(
        instituteDepartments,
        eq(instituteJoinRequests.assignedDepartmentId, instituteDepartments.id),
      )
      .where(eq(instituteJoinRequests.applicantEmail, email))
      .orderBy(desc(instituteJoinRequests.createdAt), desc(instituteJoinRequests.id));

    return NextResponse.json({ requests: myRows });
  }

  const ctx = await resolveInstituteContext(email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({
      requests: [],
      pendingCount: 0,
      pagination: buildPaginationMeta(1, 10, 0),
    });
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.members.view && !ctx.permissions.rolesAccess.view) {
    return NextResponse.json(
      { error: "You do not have permission to view joining requests." },
      { status: 403 },
    );
  }

  const { page, pageSize, offset, pattern } = parsePaginationParams(
    req.nextUrl.searchParams,
    { defaultPageSize: 10 },
  );

  const baseCond = eq(instituteJoinRequests.instituteId, ctx.institute.id);
  const conditions: SQL[] = [baseCond];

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
        requests: [],
        pendingCount: 0,
        pagination: buildPaginationMeta(1, pageSize, 0),
      });
    }

    const deptCond = ctx.permissions.members.manage
      ? or(
          eq(instituteJoinRequests.status, "PENDING"),
          inArray(instituteJoinRequests.assignedDepartmentId, accessibleDeptIds),
        )
      : inArray(instituteJoinRequests.assignedDepartmentId, accessibleDeptIds);
    if (deptCond) conditions.push(deptCond);
  }

  if (pattern) {
    const searchCond = or(
      ilike(instituteJoinRequests.applicantName, pattern),
      ilike(instituteJoinRequests.applicantEmail, pattern),
      ilike(instituteJoinRequests.status, pattern),
      ilike(instituteJoinRequests.assignedRoleName, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = and(...conditions);

  const [[totalRow], [pendingRow], rows] = await Promise.all([
    db.select({ total: count() }).from(instituteJoinRequests).where(whereClause),
    db
      .select({ total: count() })
      .from(instituteJoinRequests)
      .where(and(baseCond, eq(instituteJoinRequests.status, "PENDING"))),
    db
      .select({
        id: instituteJoinRequests.id,
        instituteId: instituteJoinRequests.instituteId,
        applicantEmail: instituteJoinRequests.applicantEmail,
        applicantName: instituteJoinRequests.applicantName,
        status: instituteJoinRequests.status,
        assignedDepartmentId: instituteJoinRequests.assignedDepartmentId,
        assignedDepartmentName: instituteDepartments.name,
        assignedRoleId: instituteJoinRequests.assignedRoleId,
        assignedRoleName: instituteJoinRequests.assignedRoleName,
        respondedByEmail: instituteJoinRequests.respondedByEmail,
        respondedAt: instituteJoinRequests.respondedAt,
        createdAt: instituteJoinRequests.createdAt,
      })
      .from(instituteJoinRequests)
      .leftJoin(
        instituteDepartments,
        eq(instituteJoinRequests.assignedDepartmentId, instituteDepartments.id),
      )
      .where(whereClause)
      .orderBy(
        sql`CASE WHEN ${instituteJoinRequests.status} = 'PENDING' THEN 0 ELSE 1 END`,
        desc(instituteJoinRequests.createdAt),
        desc(instituteJoinRequests.id),
      )
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    requests: rows,
    pendingCount: Number(pendingRow?.total ?? 0),
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
  }, { instituteId: ctx.institute.id });
}

const CreateJoinRequestSchema = z.object({
  instituteCode: z
    .string()
    .trim()
    .min(2, "Please enter a valid institute code.")
    .max(40, "Institute code is too long."),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const email = session.email.trim().toLowerCase();
  const existingCtx = await resolveInstituteContext(email);
  return withSessionRls(session, async () => {
if (existingCtx) {
    return NextResponse.json(
      { error: "You are already associated with an institute." },
      { status: 409 },
    );
  }

  const [alreadyPending] = await db
    .select({
      id: instituteJoinRequests.id,
      instituteName: institutes.name,
      instituteCode: institutes.instituteCode,
    })
    .from(instituteJoinRequests)
    .innerJoin(institutes, eq(instituteJoinRequests.instituteId, institutes.id))
    .where(
      and(
        eq(instituteJoinRequests.applicantEmail, email),
        eq(instituteJoinRequests.status, "PENDING"),
      ),
    )
    .limit(1);

  if (alreadyPending) {
    return NextResponse.json(
      {
        error: `You already have a pending joining request for ${alreadyPending.instituteName} (${alreadyPending.instituteCode}). Please pull it back before requesting to join another institute.`,
      },
      { status: 409 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateJoinRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid institute code."),
      { status: 400 },
    );
  }

  const normalizedCode = parsed.data.instituteCode.trim().toUpperCase();

  const [inst] = await db
    .select({
      id: institutes.id,
      name: institutes.name,
      instituteCode: institutes.instituteCode,
    })
    .from(institutes)
    .where(
      and(
        sql`upper(${institutes.instituteCode}) = ${normalizedCode}`,
        eq(institutes.validationStatus, "VALIDATED"),
        eq(institutes.isActive, true),
      ),
    )
    .limit(1);

  if (!inst) {
    return NextResponse.json(
      {
        error: `No active validated institute found with code "${normalizedCode}".`,
      },
      { status: 404 },
    );
  }

  const [dbUser] = await db
    .select({ fullName: users.fullName })
    .from(users)
    .where(
      and(eq(users.email, email), eq(users.userCategory, "INSTITUTE_STAFF")),
    )
    .limit(1);

  const applicantName =
    dbUser?.fullName?.trim() ||
    session.name?.trim() ||
    email.split("@")[0] ||
    "Applicant";

  const [created] = await db
    .insert(instituteJoinRequests)
    .values({
      instituteId: inst.id,
      applicantEmail: email,
      applicantName,
      status: "PENDING",
    })
    .returning();

  await recordInstituteActivity({
    instituteId: inst.id,
    actorEmail: email,
    actorName: applicantName,
    actorMemberCode: null,
    action: "JOIN_REQUEST_RECEIVED",
    entityType: "INVITATION",
    entityLabel: `${applicantName} (${email})`,
    departmentId: null,
    details: `Submitted joining request using code ${inst.instituteCode}`,
  });

  return NextResponse.json({
    ok: true,
    request: {
      ...created,
      instituteName: inst.name,
      instituteCode: inst.instituteCode,
    },
  });
  });
}

const PatchJoinRequestSchema = z.discriminatedUnion("action", [
  z.object({
    requestId: z.number().int().positive(),
    action: z.literal("WITHDRAW"),
  }),
  z.object({
    requestId: z.number().int().positive(),
    action: z.literal("REJECT"),
  }),
  z.object({
    requestId: z.number().int().positive(),
    action: z.literal("ACCEPT"),
    departmentId: z
      .number()
      .int()
      .positive("Please select a department before accepting."),
    roleId: z
      .number()
      .int()
      .positive("Please select a role before accepting."),
    designation: z.string().trim().min(2).max(80).optional(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const body = await req.json().catch(() => null);
  const parsed = PatchJoinRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid request payload."),
      { status: 400 },
    );
  }

  const email = session.email.trim().toLowerCase();
  const now = new Date();

  if (parsed.data.action === "WITHDRAW") {
    const [withdrawn] = await db
      .update(instituteJoinRequests)
      .set({
        status: "WITHDRAWN",
        respondedByEmail: email,
        respondedAt: now,
      })
      .where(
        and(
          eq(instituteJoinRequests.id, parsed.data.requestId),
          eq(instituteJoinRequests.applicantEmail, email),
          eq(instituteJoinRequests.status, "PENDING"),
        ),
      )
      .returning();

    if (!withdrawn) {
      return NextResponse.json(
        { error: "Pending joining request not found or already resolved." },
        { status: 404 },
      );
    }

    await recordInstituteActivity({
      instituteId: withdrawn.instituteId,
      actorEmail: email,
      actorName: withdrawn.applicantName,
      actorMemberCode: null,
      action: "JOIN_REQUEST_WITHDRAWN",
      entityType: "INVITATION",
      entityLabel: `${withdrawn.applicantName} (${email})`,
      departmentId: null,
      details: "Applicant withdrew their joining request",
    });

    return NextResponse.json({ ok: true, status: "WITHDRAWN" });
  }

  const ctx = await resolveInstituteContext(email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Only validated institutes can respond to joining requests." },
      { status: 403 },
    );
  }

  if (!ctx.permissions.members.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage joining requests." },
      { status: 403 },
    );
  }

  if (parsed.data.action === "REJECT") {
    const [rejected] = await db
      .update(instituteJoinRequests)
      .set({
        status: "REJECTED",
        respondedByEmail: email,
        respondedAt: now,
      })
      .where(
        and(
          eq(instituteJoinRequests.id, parsed.data.requestId),
          eq(instituteJoinRequests.instituteId, ctx.institute.id),
          eq(instituteJoinRequests.status, "PENDING"),
        ),
      )
      .returning();

    if (!rejected) {
      return NextResponse.json(
        { error: "Pending joining request not found or already resolved." },
        { status: 404 },
      );
    }

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: "JOIN_REQUEST_REJECTED",
      entityType: "INVITATION",
      entityLabel: `${rejected.applicantName} (${rejected.applicantEmail})`,
      departmentId: null,
      details: "Joining request rejected by institute authority",
    });

    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  // ACCEPT action requires valid department & role belonging to this institute
  const [dept] = await db
    .select()
    .from(instituteDepartments)
    .where(
      and(
        eq(instituteDepartments.id, parsed.data.departmentId),
        eq(instituteDepartments.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!dept) {
    return NextResponse.json(
      { error: "Selected department not found for this institute." },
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

  const [reqRow] = await db
    .select()
    .from(instituteJoinRequests)
    .where(
      and(
        eq(instituteJoinRequests.id, parsed.data.requestId),
        eq(instituteJoinRequests.instituteId, ctx.institute.id),
        eq(instituteJoinRequests.status, "PENDING"),
      ),
    )
    .limit(1);

  if (!reqRow) {
    return NextResponse.json(
      { error: "Pending joining request not found or already resolved." },
      { status: 404 },
    );
  }

  const accessLevel =
    role.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM";
  const effectivePermissions =
    accessLevel === "VC_REGISTRAR"
      ? FULL_PERMISSIONS
      : normalizePermissions(accessLevel, role.permissions);

  const roleScopeIds = extractDepartmentIds(role.scopedDepartmentIds);

  if (isDepartmentScoped(ctx)) {
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    const deptOk = canAccessDepartment(ctx, dept.id, allDepts);
    const roleOk =
      role.accessLevel !== "VC_REGISTRAR" &&
      (roleScopeIds.length === 0 ||
        roleScopeIds.every((id) => canAccessDepartment(ctx, id, allDepts)));

    if (!deptOk || !roleOk) {
      return NextResponse.json(
        {
          error:
            "You can only assign joining applicants to your assigned department and department-scoped roles.",
        },
        { status: 403 },
      );
    }
  }

  const effectiveScopeIds =
    accessLevel === "VC_REGISTRAR"
      ? []
      : Array.from(new Set([dept.id, ...roleScopeIds]));

  const applicantEmail = reqRow.applicantEmail.trim().toLowerCase();
  const [existingMember] = await db
    .select({ memberCode: instituteMembers.memberCode })
    .from(instituteMembers)
    .where(
      and(
        eq(instituteMembers.instituteId, ctx.institute.id),
        eq(instituteMembers.email, applicantEmail),
      ),
    )
    .limit(1);

  const memberCode =
    existingMember?.memberCode ??
    (await generateNextMemberCode(ctx.institute.id, ctx.institute.shortTag));

  const designation = parsed.data.designation?.trim() || role.name;

  const accepted = await db.transaction(async (tx) => {
    const [updatedReq] = await tx
      .update(instituteJoinRequests)
      .set({
        status: "ACCEPTED",
        assignedDepartmentId: dept.id,
        assignedRoleId: role.id,
        assignedRoleName: role.name,
        respondedByEmail: email,
        respondedAt: now,
      })
      .where(
        and(
          eq(instituteJoinRequests.id, reqRow.id),
          eq(instituteJoinRequests.status, "PENDING"),
        ),
      )
      .returning({ id: instituteJoinRequests.id });

    if (!updatedReq) return null;

    await tx
      .insert(instituteMembers)
      .values({
        instituteId: ctx.institute.id,
        memberCode,
        roleId: role.id,
        roleName: role.name,
        hasCustomAccess: false,
        email: applicantEmail,
        fullName: reqRow.applicantName,
        designation,
        accessLevel,
        permissions: effectivePermissions,
        scopedDepartmentIds: effectiveScopeIds,
        isCreator: false,
      })
      .onConflictDoUpdate({
        target: [instituteMembers.instituteId, instituteMembers.email],
        set: {
          memberCode,
          roleId: role.id,
          roleName: role.name,
          hasCustomAccess: false,
          fullName: reqRow.applicantName,
          designation,
          accessLevel,
          permissions: effectivePermissions,
          scopedDepartmentIds: effectiveScopeIds,
          updatedAt: now,
        },
      });

    return updatedReq;
  });

  if (!accepted) {
    return NextResponse.json(
      { error: "Joining request was already processed." },
      { status: 409 },
    );
  }

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "JOIN_REQUEST_ACCEPTED",
    entityType: "MEMBER",
    entityLabel: `${reqRow.applicantName} (${memberCode})`,
    departmentId: dept.id,
    details: `Accepted joining request · Dept: ${dept.name} (${dept.code}) · Role: ${role.name}`,
  });

  return NextResponse.json({
    ok: true,
    status: "ACCEPTED",
    memberCode,
  });
  });
}
