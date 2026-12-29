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
import { a2aActivities } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { resolveA2AContext } from "@/lib/a2a-rbac";
import { sanitizeActivityForViewer } from "@/lib/activity-redaction";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (!ctx.isSuperAdmin && !ctx.permissions.activity.view) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const { page, pageSize, offset, pattern } = parsePaginationParams(sp, {
    defaultPageSize: 15,
  });
  const entityTypeParam = sp.get("entityType");
  const deptIdParam = sp.get("departmentId");
  const actorEmailParam = sp.get("actorEmail");

  const isTopAdmin = ctx.isSuperAdmin || ctx.accessLevel === "SUPER_ADMIN";
  const canViewSensitive =
    isTopAdmin || Boolean(ctx.permissions.activity.showSensitive);
  const conditions: SQL[] = [];

  // Enforce strict department-wise RBAC scoping for non-admin roles;
  // SUPER_ADMIN sees all A2A activities (including HQ / Portal-wide where departmentId is null).
  if (!isTopAdmin) {
    conditions.push(isNotNull(a2aActivities.departmentId));
    if (ctx.scopedDepartmentIds.length === 0) {
      return NextResponse.json({
        activities: [],
        pagination: buildPaginationMeta(1, pageSize, 0),
      });
    }
    conditions.push(
      inArray(a2aActivities.departmentId, ctx.scopedDepartmentIds),
    );
  }

  if (actorEmailParam && actorEmailParam !== "ALL") {
    conditions.push(
      eq(a2aActivities.actorEmail, actorEmailParam.trim().toLowerCase()),
    );
  }

  if (entityTypeParam && entityTypeParam !== "ALL") {
    conditions.push(eq(a2aActivities.entityType, entityTypeParam));
  }

  if (deptIdParam && deptIdParam !== "ALL") {
    if (deptIdParam === "GENERAL" && isTopAdmin) {
      conditions.push(isNull(a2aActivities.departmentId));
    } else {
      const parsedDept = Number.parseInt(deptIdParam, 10);
      if (Number.isFinite(parsedDept) && parsedDept > 0) {
        conditions.push(eq(a2aActivities.departmentId, parsedDept));
      }
    }
  }

  if (pattern) {
    const searchCond = or(
      ilike(a2aActivities.actorName, pattern),
      ilike(a2aActivities.actorEmail, pattern),
      ilike(a2aActivities.actorStaffCode, pattern),
      ilike(a2aActivities.action, pattern),
      ilike(a2aActivities.entityLabel, pattern),
      ilike(a2aActivities.details, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(a2aActivities).where(whereClause),
    db
      .select()
      .from(a2aActivities)
      .where(whereClause)
      .orderBy(desc(a2aActivities.createdAt), desc(a2aActivities.id))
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
  });
}
