import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courses, instituteDepartments, masterCourses } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { formatCourseId } from "@/lib/id-generator";
import {
  canAccessDepartment,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { deriveCourseCodeAndTitle } from "@/lib/master-courses";

const CourseSchema = z.object({
  masterCourseId: z.number().int().positive(),
  hasSpecialization: z.boolean().default(false),
  specializationName: z.string().max(100).optional(),
  departmentId: z.number().int().positive(),
  durationYears: z.number().int().min(1).max(8).default(4),
  termType: z.enum(["SEMESTER", "TRIMESTER"]).default("SEMESTER"),
});

const UpdateCourseSchema = z.object({
  courseId: z.number().int().positive(),
  durationYears: z.number().int().min(1).max(8),
  termType: z.enum(["SEMESTER", "TRIMESTER"]),
});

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
      { error: parsed.error.issues[0]?.message || "Invalid course details" },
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
    year: 2000 + ctx.institute.academicYear,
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
        durationYears: parsed.data.durationYears,
        termType: parsed.data.termType,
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
      details: `${created.durationYears} yr(s) · ${created.termType} · Dept: ${dept.name}`,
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
      { error: parsed.error.issues[0]?.message || "Invalid course update" },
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

  const [updated] = await db
    .update(courses)
    .set({
      durationYears: parsed.data.durationYears,
      termType: parsed.data.termType,
    })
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
    departmentId: target.instituteDepartmentId,
    details: `Updated structure to ${updated.durationYears} yr(s) · ${updated.termType}`,
  });

  return NextResponse.json({ ok: true, course: updated });
}
