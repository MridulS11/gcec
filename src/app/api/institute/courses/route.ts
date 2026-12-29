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
  courseSubjects,
  courses,
  instituteDepartments,
  masterCourses,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { formatCourseId } from "@/lib/id-generator";
import {
  canAccessDepartment,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { deriveCourseCodeAndTitle } from "@/lib/master-courses";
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
      courses: [],
      courseSubjects: [],
      pagination: buildPaginationMeta(1, 10, 0),
    });
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.courses.view) {
    return NextResponse.json(
      { error: "You do not have permission to view courses." },
      { status: 403 },
    );
  }

  const sp = req.nextUrl.searchParams;
  const { page, pageSize, offset, pattern } = parsePaginationParams(sp, {
    defaultPageSize: 10,
  });
  const deptIdParam = sp.get("departmentId");

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  const accessibleDeptIds = allDepts
    .filter((d) => canAccessDepartment(ctx, d.id, allDepts))
    .map((d) => d.id);

  if (accessibleDeptIds.length === 0) {
    return NextResponse.json({
      courses: [],
      courseSubjects: [],
      pagination: buildPaginationMeta(1, pageSize, 0),
    });
  }

  const conditions: SQL[] = [
    eq(courses.instituteId, ctx.institute.id),
    inArray(courses.instituteDepartmentId, accessibleDeptIds),
  ];

  if (deptIdParam && deptIdParam !== "ALL") {
    const parsedDept = Number.parseInt(deptIdParam, 10);
    if (Number.isFinite(parsedDept) && parsedDept > 0) {
      conditions.push(eq(courses.instituteDepartmentId, parsedDept));
    }
  }

  if (pattern) {
    const searchCond = or(
      ilike(courses.title, pattern),
      ilike(courses.courseId, pattern),
      ilike(courses.courseCode, pattern),
      ilike(courses.specializationName, pattern),
      ilike(courses.termType, pattern),
      sql`CAST(${courses.startYear} AS TEXT) ILIKE ${pattern}`,
      ilike(instituteDepartments.name, pattern),
      ilike(instituteDepartments.code, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = and(...conditions);

  const [[totalRow], rows] = await Promise.all([
    db
      .select({ total: count() })
      .from(courses)
      .leftJoin(
        instituteDepartments,
        eq(courses.instituteDepartmentId, instituteDepartments.id),
      )
      .where(whereClause),
    db
      .select({ course: courses })
      .from(courses)
      .leftJoin(
        instituteDepartments,
        eq(courses.instituteDepartmentId, instituteDepartments.id),
      )
      .where(whereClause)
      .orderBy(desc(courses.createdAt), desc(courses.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  const pageCourses = rows.map((r) => r.course);
  const pageCourseIds = pageCourses.map((c) => c.id);
  const pageSubjects =
    pageCourseIds.length > 0
      ? await db
          .select()
          .from(courseSubjects)
          .where(inArray(courseSubjects.courseId, pageCourseIds))
          .orderBy(courseSubjects.yearNumber, courseSubjects.termNumber)
      : [];

  return NextResponse.json({
    courses: pageCourses,
    courseSubjects: pageSubjects,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
  }, { instituteId: ctx.institute.id });
}

const CourseSchema = z.object({
  masterCourseId: z.number().int().positive(),
  hasSpecialization: z.boolean().default(false),
  specializationName: z.string().max(100).optional(),
  departmentId: z.number().int().positive(),
  startYear: z.number().int().min(2000).max(2100).default(2026),
  durationYears: z.number().int().min(1).max(8).default(4),
  termType: z.enum(["SEMESTER", "TRIMESTER"]).default("SEMESTER"),
  feeAmount: z.number().min(0).max(100000000).nullable().optional(),
  feeCurrency: z.string().trim().min(3).max(8).optional(),
});

const UpdateCourseSchema = z.union([
  z.object({
    courseId: z.number().int().positive(),
    action: z.literal("TOGGLE_PAUSE"),
    isActive: z.boolean(),
  }),
  z.object({
    courseId: z.number().int().positive(),
    action: z.literal("UPDATE").optional(),
    durationYears: z.number().int().min(1).max(8),
    termType: z.enum(["SEMESTER", "TRIMESTER"]),
    startYear: z.number().int().min(2000).max(2100).optional(),
    departmentId: z.number().int().positive().optional(),
    feeAmount: z.number().min(0).max(100000000).nullable().optional(),
    feeCurrency: z.string().trim().min(3).max(8).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      {
        error:
          "Institute must be validated by A2A Admin before adding courses.",
      },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.courses.manage) {
    return NextResponse.json(
      { error: "You do not have permission to add or manage courses." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid course details"),
      { status: 400 },
    );
  }

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  const dept = allDepts.find((d) => d.id === parsed.data.departmentId);
  if (!dept) {
    return NextResponse.json(
      { error: "Department not found" },
      { status: 404 },
    );
  }

  if (!canAccessDepartment(ctx, dept.id, allDepts)) {
    return NextResponse.json(
      { error: "You do not have permission to add courses in this department." },
      { status: 403 },
    );
  }

  if (
    parsed.data.hasSpecialization &&
    (!parsed.data.specializationName ||
      parsed.data.specializationName.trim().length < 2)
  ) {
    return NextResponse.json(
      { error: "Please enter a specialization name." },
      { status: 400 },
    );
  }

  const [master] = await db
    .select()
    .from(masterCourses)
    .where(eq(masterCourses.id, parsed.data.masterCourseId))
    .limit(1);

  if (!master) {
    return NextResponse.json(
      { error: "Selected master course was not found in the catalog." },
      { status: 404 },
    );
  }

  const derived = deriveCourseCodeAndTitle(
    master,
    parsed.data.hasSpecialization,
    parsed.data.specializationName,
  );

  const courseId = formatCourseId({
    instituteTag: ctx.institute.shortTag,
    courseCode: derived.courseCode,
    year: parsed.data.startYear,
  });

  try {
    const [created] = await db
      .insert(courses)
      .values({
        courseId,
        courseCode: derived.courseCode,
        title: derived.title,
        masterCourseId: master.id,
        hasSpecialization: parsed.data.hasSpecialization,
        specializationName: derived.specializationName,
        instituteId: ctx.institute.id,
        instituteDepartmentId: dept.id,
        academicYear: ctx.institute.academicYear,
        startYear: parsed.data.startYear,
        durationYears: parsed.data.durationYears,
        termType: parsed.data.termType,
        feeAmount: parsed.data.feeAmount ?? null,
        feeCurrency: parsed.data.feeCurrency?.trim().toUpperCase() || "USD",
        isActive: true,
      })
      .returning();

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: session.email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: "COURSE_CREATED",
      entityType: "COURSE",
      entityLabel: `${created.title} (${created.courseId})`,
      departmentId: dept.id,
      details: `Starts ${created.startYear} · ${created.durationYears} yr(s) · ${created.termType} · Dept: ${dept.name}`,
    });

    return NextResponse.json({ ok: true, course: created });
  } catch (err) {
    const code =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      return NextResponse.json(
        { error: `Course ID ${courseId} already exists.` },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Failed to add course." },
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
      { error: "Institute must be validated to update courses." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.courses.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage courses." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid course update"),
      { status: 400 },
    );
  }

  const [target] = await db
    .select()
    .from(courses)
    .where(
      and(
        eq(courses.id, parsed.data.courseId),
        eq(courses.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  if (!canAccessDepartment(ctx, target.instituteDepartmentId, allDepts)) {
    return NextResponse.json(
      { error: "You do not have permission to edit this course." },
      { status: 403 },
    );
  }

  if ("action" in parsed.data && parsed.data.action === "TOGGLE_PAUSE") {
    const [updated] = await db
      .update(courses)
      .set({ isActive: parsed.data.isActive })
      .where(eq(courses.id, target.id))
      .returning();

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: session.email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: parsed.data.isActive ? "COURSE_RESUMED" : "COURSE_PAUSED",
      entityType: "COURSE",
      entityLabel: `${updated.title} (${updated.courseId})`,
      departmentId: target.instituteDepartmentId,
      details: parsed.data.isActive
        ? "Resumed course intake"
        : "Paused course intake",
    });

    return NextResponse.json({ ok: true, course: updated });
  }

  let nextDeptId = target.instituteDepartmentId;
  const nextDeptRequested =
    "departmentId" in parsed.data ? parsed.data.departmentId : undefined;
  if (nextDeptRequested) {
    const targetDept = allDepts.find((d) => d.id === nextDeptRequested);
    if (!targetDept || !canAccessDepartment(ctx, targetDept.id, allDepts)) {
      return NextResponse.json(
        { error: "Selected department is unavailable or forbidden." },
        { status: 403 },
      );
    }
    nextDeptId = targetDept.id;
  }

  const updateFields = {
    durationYears:
      "durationYears" in parsed.data
        ? parsed.data.durationYears
        : target.durationYears,
    termType:
      "termType" in parsed.data ? parsed.data.termType : target.termType,
    startYear:
      "startYear" in parsed.data && typeof parsed.data.startYear === "number"
        ? parsed.data.startYear
        : target.startYear,
    feeAmount:
      "feeAmount" in parsed.data && parsed.data.feeAmount !== undefined
        ? parsed.data.feeAmount
        : target.feeAmount,
    feeCurrency:
      "feeCurrency" in parsed.data && parsed.data.feeCurrency
        ? parsed.data.feeCurrency.toUpperCase()
        : target.feeCurrency,
    instituteDepartmentId: nextDeptId,
  };

  const [updated] = await db
    .update(courses)
    .set(updateFields)
    .where(eq(courses.id, target.id))
    .returning();

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "COURSE_UPDATED",
    entityType: "COURSE",
    entityLabel: `${updated.title} (${updated.courseId})`,
    departmentId: nextDeptId,
    details: `Updated course (Starts ${updated.startYear} · ${updated.durationYears} yr(s) · ${updated.termType}${updated.feeAmount !== null && updated.feeAmount !== undefined ? ` · Fee: ${updated.feeCurrency} ${updated.feeAmount}/${updated.termType === "TRIMESTER" ? "tri" : "sem"}` : ""})`,
  });

  return NextResponse.json({ ok: true, course: updated });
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
      { error: "Institute must be validated to delete courses." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.courses.manage) {
    return NextResponse.json(
      { error: "You do not have permission to delete courses." },
      { status: 403 },
    );
  }

  const courseId = Number(new URL(req.url).searchParams.get("courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) {
    return NextResponse.json({ error: "Invalid courseId" }, { status: 400 });
  }

  const [target] = await db
    .select()
    .from(courses)
    .where(
      and(eq(courses.id, courseId), eq(courses.instituteId, ctx.institute.id)),
    )
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  if (!canAccessDepartment(ctx, target.instituteDepartmentId, allDepts)) {
    return NextResponse.json(
      { error: "You do not have permission to delete this course." },
      { status: 403 },
    );
  }

  await db.delete(courses).where(eq(courses.id, target.id));

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "COURSE_DELETED",
    entityType: "COURSE",
    entityLabel: `${target.title} (${target.courseId})`,
    departmentId: target.instituteDepartmentId,
    details: "Deleted course and associated subjects",
  });

  return NextResponse.json({ ok: true });
  }, { instituteId: ctx.institute.id });
}
