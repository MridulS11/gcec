import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  courses,
  courseSubjects,
  instituteDepartments,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  canAccessDepartment,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

const AddSubjectSchema = z.object({
  courseId: z.number().int().positive(),
  yearNumber: z.number().int().min(1).max(8),
  termNumber: z.number().int().min(1).max(3),
  subjectCode: z.string().max(24).optional(),
  subjectName: z.string().min(2).max(160),
  credits: z.number().int().min(0).max(30),
  weeklyTheoryCount: z.number().int().min(0).max(40),
  weeklyLabCount: z.number().int().min(0).max(40),
  topics: z.array(z.string().min(1).max(160)).default([]),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to manage course subjects." },
      { status: 403 },
    );
  }

  if (!ctx.permissions.courses.manage) {
    return NextResponse.json(
      { error: "You do not have permission to add subjects to courses." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = AddSubjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid subject details" },
      { status: 400 },
    );
  }

  const [course] = await db
    .select()
    .from(courses)
    .where(
      and(
        eq(courses.id, parsed.data.courseId),
        eq(courses.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  if (!canAccessDepartment(ctx, course.instituteDepartmentId, allDepts)) {
    return NextResponse.json(
      { error: "You do not have permission to manage subjects for this course." },
      { status: 403 },
    );
  }

  if (parsed.data.yearNumber > course.durationYears) {
    return NextResponse.json(
      {
        error: `Year must be between 1 and ${course.durationYears} for this course.`,
      },
      { status: 400 },
    );
  }

  const maxTerms = course.termType === "TRIMESTER" ? 3 : 2;
  if (parsed.data.termNumber > maxTerms) {
    return NextResponse.json(
      {
        error: `${course.termType === "TRIMESTER" ? "Trimester" : "Semester"} must be between 1 and ${maxTerms}.`,
      },
      { status: 400 },
    );
  }

  const cleanTopics = parsed.data.topics
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  const [created] = await db
    .insert(courseSubjects)
    .values({
      courseId: course.id,
      instituteId: ctx.institute.id,
      yearNumber: parsed.data.yearNumber,
      termNumber: parsed.data.termNumber,
      subjectCode: parsed.data.subjectCode?.trim().toUpperCase() || null,
      subjectName: parsed.data.subjectName.trim(),
      credits: parsed.data.credits,
      weeklyTheoryCount: parsed.data.weeklyTheoryCount,
      weeklyLabCount: parsed.data.weeklyLabCount,
      topics: cleanTopics,
    })
    .returning();

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "SUBJECT_ADDED",
    entityType: "SUBJECT",
    entityLabel: created.subjectCode
      ? `${created.subjectCode} · ${created.subjectName}`
      : created.subjectName,
    departmentId: course.instituteDepartmentId,
    details: `Course ${course.courseId} · Year ${created.yearNumber} · ${course.termType === "TRIMESTER" ? "Trimester" : "Semester"} ${created.termNumber} (${created.credits} credits)`,
  });

  return NextResponse.json({ ok: true, subject: created });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to delete subjects." },
      { status: 403 },
    );
  }

  if (!ctx.permissions.courses.manage) {
    return NextResponse.json(
      { error: "You do not have permission to delete course subjects." },
      { status: 403 },
    );
  }

  const subjectId = Number(req.nextUrl.searchParams.get("subjectId"));
  if (!Number.isInteger(subjectId) || subjectId <= 0) {
    return NextResponse.json(
      { error: "Valid subjectId is required." },
      { status: 400 },
    );
  }

  const [subject] = await db
    .select()
    .from(courseSubjects)
    .where(
      and(
        eq(courseSubjects.id, subjectId),
        eq(courseSubjects.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!subject) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.id, subject.courseId))
    .limit(1);

  if (course) {
    const allDepts = await db
      .select()
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    if (!canAccessDepartment(ctx, course.instituteDepartmentId, allDepts)) {
      return NextResponse.json(
        { error: "You do not have permission to manage subjects for this course." },
        { status: 403 },
      );
    }
  }

  await db.delete(courseSubjects).where(eq(courseSubjects.id, subject.id));

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "SUBJECT_REMOVED",
    entityType: "SUBJECT",
    entityLabel: subject.subjectCode
      ? `${subject.subjectCode} · ${subject.subjectName}`
      : subject.subjectName,
    departmentId: course?.instituteDepartmentId ?? null,
    details: course
      ? `Removed from ${course.courseId} (Year ${subject.yearNumber}, Term ${subject.termNumber})`
      : `Removed subject ID ${subject.id}`,
  });

  return NextResponse.json({ ok: true });
}
