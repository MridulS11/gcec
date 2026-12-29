import { NextRequest, NextResponse } from "next/server";
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import { instituteActivities, instituteDepartments } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  canAccessDepartment,
  isInstituteTopAdmin,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { sanitizeActivityForViewer } from "@/lib/activity-redaction";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({
      activities: [],
      pagination: buildPaginationMeta(1, 15, 0),
    });
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.activity.view) {
    return NextResponse.json(
      { error: "You do not have permission to view institute activity." },
      { status: 403 },
    );
  }

  const sp = req.nextUrl.searchParams;
  const { page, pageSize, offset, pattern } = parsePaginationParams(sp, {
    defaultPageSize: 15,
  });
  const entityTypeParam = sp.get("entityType");
  const deptIdParam = sp.get("departmentId");
  const actorEmailParam = sp.get("actorEmail");

  const isTopAdmin = isInstituteTopAdmin(ctx);
  const canViewSensitive =
    isTopAdmin || Boolean(ctx.permissions.activity.showSensitive);

  const conditions: SQL[] = [
    eq(instituteActivities.instituteId, ctx.institute.id),
  ];

  // Enforce strict department-wise RBAC scoping for non-admin roles;
  // SUPER_ADMIN and VC_REGISTRAR see all institute activities (including institute-wide).
  if (!isTopAdmin) {
    conditions.push(isNotNull(instituteActivities.departmentId));
    if (ctx.scopedDepartmentIds.length === 0) {
      return NextResponse.json({
        activities: [],
        pagination: buildPaginationMeta(1, pageSize, 0),
      });
    }
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    const allowedDeptIds = allDepts
      .filter((d) => canAccessDepartment(ctx, d.id, allDepts))
      .map((d) => d.id);

    if (allowedDeptIds.length === 0) {
      return NextResponse.json({
        activities: [],
        pagination: buildPaginationMeta(1, pageSize, 0),
      });
    }
    conditions.push(inArray(instituteActivities.departmentId, allowedDeptIds));
  }

  if (actorEmailParam && actorEmailParam !== "ALL") {
    conditions.push(
      eq(instituteActivities.actorEmail, actorEmailParam.trim().toLowerCase()),
    );
  }

  if (entityTypeParam && entityTypeParam !== "ALL") {
    conditions.push(eq(instituteActivities.entityType, entityTypeParam));
  }

  if (deptIdParam && deptIdParam !== "ALL") {
    if (deptIdParam === "GENERAL" && isTopAdmin) {
      conditions.push(isNull(instituteActivities.departmentId));
    } else {
      const parsedDept = Number.parseInt(deptIdParam, 10);
      if (Number.isFinite(parsedDept) && parsedDept > 0) {
        const subDepts = await db
          .select({ id: instituteDepartments.id })
          .from(instituteDepartments)
          .where(
            and(
              eq(instituteDepartments.instituteId, ctx.institute.id),
              eq(instituteDepartments.parentDepartmentId, parsedDept),
            ),
          );
        const matchingIds = [parsedDept, ...subDepts.map((s) => s.id)];
        conditions.push(inArray(instituteActivities.departmentId, matchingIds));
      }
    }
  }

  if (pattern) {
    const searchCond = or(
      ilike(instituteActivities.actorName, pattern),
      ilike(instituteActivities.actorEmail, pattern),
      ilike(instituteActivities.actorMemberCode, pattern),
      ilike(instituteActivities.action, pattern),
      ilike(instituteActivities.entityLabel, pattern),
      ilike(instituteActivities.details, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = and(...conditions);

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(instituteActivities).where(whereClause),
    db
      .select()
      .from(instituteActivities)
      .where(whereClause)
      .orderBy(desc(instituteActivities.createdAt), desc(instituteActivities.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    activities: rows.map((row) =>
      sanitizeActivityForViewer(row, canViewSensitive),
    ),
    canViewSensitive,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
  }, { instituteId: ctx.institute.id });
}
