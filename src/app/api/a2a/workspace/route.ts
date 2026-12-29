import { NextResponse } from "next/server";
import { and, asc, count, desc, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  a2aActivities,
  a2aDepartments,
  a2aRoles,
  a2aStaffInvitations,
  a2aStaffMembers,
  courses,
  institutes,
  scholarships,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { ensureMasterCourses } from "@/lib/master-courses";
import {
  canViewA2AActivity,
  ensureA2ASeedData,
  generateNextA2AStaffCode,
  normalizeA2APermissions,
  resolveA2AContext,
} from "@/lib/a2a-rbac";
import { sanitizeActivityForViewer } from "@/lib/activity-redaction";

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
try {

    const ctx = await resolveA2AContext(session.email);

    if (!ctx.isAuthorized) {
      return NextResponse.json({
        rbac: {
          isAuthorized: false,
          hasPendingInvite: ctx.hasPendingInvite,
          isSuperAdmin: false,
          accessLevel: ctx.accessLevel,
          permissions: ctx.permissions,
          scopedDepartmentIds: [],
        },
        departments: [],
        roles: [],
        staffMembers: [],
        invitations: [],
        masterCourses: [],
        validatedInstitutes: [],
        scholarships: [],
        activities: [],
        counts: { pendingInstitutes: 0, pendingStudents: 0 },
      });
    }

    await ensureA2ASeedData();

    const departments = await db
      .select()
      .from(a2aDepartments)
      .orderBy(asc(a2aDepartments.name));
    const allMasterCourses = await ensureMasterCourses();
    const rawValidatedInstitutes = await db
      .select({
        id: institutes.id,
        instituteCode: institutes.instituteCode,
        name: institutes.name,
      })
      .from(institutes)
      .where(eq(institutes.validationStatus, "VALIDATED"))
      .orderBy(asc(institutes.name));
    const activeCourseRows = await db
      .select({
        instituteId: courses.instituteId,
        masterCourseId: courses.masterCourseId,
      })
      .from(courses)
      .where(and(eq(courses.isActive, true), isNotNull(courses.masterCourseId)));

    const offeredMap = new Map<number, Set<number>>();
    for (const row of activeCourseRows) {
      if (row.masterCourseId === null) continue;
      let set = offeredMap.get(row.instituteId);
      if (!set) {
        set = new Set<number>();
        offeredMap.set(row.instituteId, set);
      }
      set.add(row.masterCourseId);
    }

    const validatedInstitutes = rawValidatedInstitutes.map((inst) => ({
      ...inst,
      offeredMasterCourseIds: Array.from(offeredMap.get(inst.id) ?? []),
    }));

    const canViewRolesOrStaff =
      ctx.isSuperAdmin ||
      ctx.permissions.rolesAccess.view ||
      ctx.permissions.staff.view;

    let roles: (typeof a2aRoles.$inferSelect)[] = [];
    let staffMembers: (typeof a2aStaffMembers.$inferSelect)[] = [];
    let invitations: (typeof a2aStaffInvitations.$inferSelect)[] = [];

    if (canViewRolesOrStaff) {
      roles = await db.select().from(a2aRoles).orderBy(asc(a2aRoles.createdAt));
      staffMembers = await db
        .select()
        .from(a2aStaffMembers)
        .orderBy(desc(a2aStaffMembers.isSuperAdmin), a2aStaffMembers.createdAt);
      invitations = await db
        .select()
        .from(a2aStaffInvitations)
        .orderBy(desc(a2aStaffInvitations.createdAt));

      // Sync ACCEPTED invitations not yet in a2aStaffMembers
      const existingEmails = new Set(
        staffMembers.map((m) => m.email.toLowerCase()),
      );
      const missingAccepted = invitations.filter(
        (inv) =>
          inv.status === "ACCEPTED" &&
          !existingEmails.has(inv.invitedEmail.trim().toLowerCase()),
      );
      if (missingAccepted.length > 0) {
        for (const inv of missingAccepted) {
          const level =
            inv.accessLevel === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM";
          const perms = normalizeA2APermissions(level, inv.permissions);
          const scoped =
            level === "SUPER_ADMIN"
              ? []
              : Array.isArray(inv.scopedDepartmentIds)
                ? (inv.scopedDepartmentIds as unknown[]).filter(
                    (id): id is number => typeof id === "number",
                  )
                : [];
          const staffCode = await generateNextA2AStaffCode();
          await db
            .insert(a2aStaffMembers)
            .values({
              staffCode,
              roleId: inv.roleId ?? null,
              roleName: inv.roleName ?? null,
              hasCustomAccess: inv.hasCustomAccess ?? false,
              email: inv.invitedEmail.trim().toLowerCase(),
              designation: inv.designation,
              accessLevel: level,
              permissions: perms,
              scopedDepartmentIds: scoped,
              isSuperAdmin: level === "SUPER_ADMIN",
            })
            .onConflictDoNothing();
        }
        staffMembers = await db
          .select()
          .from(a2aStaffMembers)
          .orderBy(
            desc(a2aStaffMembers.isSuperAdmin),
            a2aStaffMembers.createdAt,
          );
      }

      // Backfill missing staffCode
      const missingCode = staffMembers.filter((m) => !m.staffCode);
      if (missingCode.length > 0) {
        for (const m of missingCode) {
          const nextCode = await generateNextA2AStaffCode();
          await db
            .update(a2aStaffMembers)
            .set({ staffCode: nextCode })
            .where(eq(a2aStaffMembers.id, m.id));
        }
        staffMembers = await db
          .select()
          .from(a2aStaffMembers)
          .orderBy(
            desc(a2aStaffMembers.isSuperAdmin),
            a2aStaffMembers.createdAt,
          );
      }
    }

    const allScholarships =
      ctx.isSuperAdmin ||
      ctx.permissions.scholarships.view ||
      ctx.permissions.students.view
        ? await db
            .select()
            .from(scholarships)
            .orderBy(desc(scholarships.createdAt))
        : [];

    const canViewSensitive =
      ctx.isSuperAdmin || Boolean(ctx.permissions.activity.showSensitive);
    let activities: ReturnType<
      typeof sanitizeActivityForViewer<typeof a2aActivities.$inferSelect>
    >[] = [];
    if (ctx.isSuperAdmin || ctx.permissions.activity.view) {
      const raw = await db
        .select()
        .from(a2aActivities)
        .orderBy(desc(a2aActivities.createdAt))
        .limit(200);
      activities = raw
        .filter((act) => canViewA2AActivity(ctx, act.departmentId))
        .map((row) => sanitizeActivityForViewer(row, canViewSensitive));
    }

    const [[pendingInstRow], [pendingStudRow]] = await Promise.all([
      db
        .select({ total: count() })
        .from(institutes)
        .where(ne(institutes.validationStatus, "VALIDATED")),
      db
        .select({ total: count() })
        .from(studentSubmissions)
        .where(eq(studentSubmissions.isValidated, false)),
    ]);

    return NextResponse.json({
      rbac: {
        isAuthorized: true,
        hasPendingInvite: false,
        isSuperAdmin: ctx.isSuperAdmin,
        accessLevel: ctx.accessLevel,
        permissions: ctx.permissions,
        scopedDepartmentIds: ctx.scopedDepartmentIds,
      },
      departments,
      roles,
      staffMembers,
      invitations,
      masterCourses: allMasterCourses,
      validatedInstitutes,
      scholarships: allScholarships,
      activities,
      counts: {
        pendingInstitutes: Number(pendingInstRow?.total ?? 0),
        pendingStudents: Number(pendingStudRow?.total ?? 0),
      },
    });
  } catch (err) {
    console.error("Failed to load A2A workspace:", err);
    return NextResponse.json(
      { error: "Unable to load workspace data. Please try again." },
      { status: 500 },
    );
  }
  });
}
