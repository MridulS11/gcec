import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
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

const BulkSubjectItemSchema = z.object({
  id: z.number().int().positive().nullable().optional(),
  yearNumber: z.number().int().min(1).max(8),
  termNumber: z.number().int().min(1).max(3),
  subjectCode: z.string().max(24).nullable().optional(),
  subjectName: z.string().trim().min(2).max(160),
  credits: z.number().int().min(0).max(30),
  weeklyTheoryCount: z.number().int().min(0).max(40),
  weeklyLabCount: z.number().int().min(0).max(40),
  topics: z.array(z.string().min(1).max(160)).default([]),
});

const BulkSyncSchema = z.object({
  courseId: z.number().int().positive(),
  subjects: z.array(BulkSubjectItemSchema).max(500),
});

const UpdateSubjectSchema = z.object({
  subjectId: z.number().int().positive(),
  yearNumber: z.number().int().min(1).max(8),
  termNumber: z.number().int().min(1).max(3),
  subjectCode: z.string().max(24).nullable().optional(),
  subjectName: z.string().trim().min(2).max(160),
  credits: z.number().int().min(0).max(30),
  weeklyTheoryCount: z.number().int().min(0).max(40),
  weeklyLabCount: z.number().int().min(0).max(40),
  topics: z.array(z.string().min(1).max(160)).default([]),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to view course subjects." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.courses.view) {
    return NextResponse.json(
      { error: "You do not have permission to view course subjects." },
      { status: 403 },
    );
  }

  const courseId = Number(req.nextUrl.searchParams.get("courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) {
    return NextResponse.json(
      { error: "Valid courseId is required." },
      { status: 400 },
    );
  }

  const [course] = await db
    .select()
    .from(courses)
    .where(
      and(eq(courses.id, courseId), eq(courses.instituteId, ctx.institute.id)),
    )
    .limit(1);

  if (!course) {
    return NextResponse.json({ error: "Course not found." }, { status: 404 });
  }

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  if (!canAccessDepartment(ctx, course.instituteDepartmentId, allDepts)) {
    return NextResponse.json(
      { error: "You do not have permission to access this course." },
      { status: 403 },
    );
  }

  const subjects = await db
    .select()
    .from(courseSubjects)
    .where(
      and(
        eq(courseSubjects.courseId, course.id),
        eq(courseSubjects.instituteId, ctx.institute.id),
      ),
    )
    .orderBy(
      asc(courseSubjects.yearNumber),
      asc(courseSubjects.termNumber),
      asc(courseSubjects.id),
    );

  return NextResponse.json({ course, subjects });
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
      { error: "Institute must be validated to manage course subjects." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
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
  }, { instituteId: ctx.institute.id });
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to ingest curriculum." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.courses.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage course subjects." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = BulkSyncSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Invalid curriculum ingestion payload",
      },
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
      {
        error:
          "You do not have permission to ingest curriculum for this course.",
      },
      { status: 403 },
    );
  }

  const maxYears = course.durationYears || 4;
  const maxTerms = course.termType === "TRIMESTER" ? 3 : 2;
  const termWord = course.termType === "TRIMESTER" ? "Trimester" : "Semester";

  for (let i = 0; i < parsed.data.subjects.length; i += 1) {
    const item = parsed.data.subjects[i];
    if (item.yearNumber < 1 || item.yearNumber > maxYears) {
      return NextResponse.json(
        {
          error: `Row "${item.subjectName}": Year ${item.yearNumber} exceeds course duration (${maxYears} years).`,
        },
        { status: 400 },
      );
    }
    if (item.termNumber < 1 || item.termNumber > maxTerms) {
      return NextResponse.json(
        {
          error: `Row "${item.subjectName}": ${termWord} ${item.termNumber} is invalid for ${course.termType}.`,
        },
        { status: 400 },
      );
    }
  }

  const result = await db.transaction(async (tx) => {
    const existingRows = await tx
      .select({ id: courseSubjects.id })
      .from(courseSubjects)
      .where(
        and(
          eq(courseSubjects.courseId, course.id),
          eq(courseSubjects.instituteId, ctx.institute.id),
        ),
      );

    const existingIdSet = new Set(existingRows.map((r) => r.id));
    const seenKeepIds = new Set<number>();

    const toUpdate: {
      id: number;
      yearNumber: number;
      termNumber: number;
      subjectCode: string | null;
      subjectName: string;
      credits: number;
      weeklyTheoryCount: number;
      weeklyLabCount: number;
      topics: string[];
    }[] = [];

    const toInsert: {
      courseId: number;
      instituteId: number;
      yearNumber: number;
      termNumber: number;
      subjectCode: string | null;
      subjectName: string;
      credits: number;
      weeklyTheoryCount: number;
      weeklyLabCount: number;
      topics: string[];
    }[] = [];

    for (const item of parsed.data.subjects) {
      const cleanCode = item.subjectCode?.trim().toUpperCase() || null;
      const cleanName = item.subjectName.trim();
      const cleanTopics = item.topics
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      if (
        item.id &&
        existingIdSet.has(item.id) &&
        !seenKeepIds.has(item.id)
      ) {
        seenKeepIds.add(item.id);
        toUpdate.push({
          id: item.id,
          yearNumber: item.yearNumber,
          termNumber: item.termNumber,
          subjectCode: cleanCode,
          subjectName: cleanName,
          credits: item.credits,
          weeklyTheoryCount: item.weeklyTheoryCount,
          weeklyLabCount: item.weeklyLabCount,
          topics: cleanTopics,
        });
      } else {
        toInsert.push({
          courseId: course.id,
          instituteId: ctx.institute.id,
          yearNumber: item.yearNumber,
          termNumber: item.termNumber,
          subjectCode: cleanCode,
          subjectName: cleanName,
          credits: item.credits,
          weeklyTheoryCount: item.weeklyTheoryCount,
          weeklyLabCount: item.weeklyLabCount,
          topics: cleanTopics,
        });
      }
    }

    const toDeleteIds = existingRows
      .map((r) => r.id)
      .filter((id) => !seenKeepIds.has(id));

    if (toDeleteIds.length > 0) {
      await tx
        .delete(courseSubjects)
        .where(
          and(
            eq(courseSubjects.courseId, course.id),
            eq(courseSubjects.instituteId, ctx.institute.id),
            inArray(courseSubjects.id, toDeleteIds),
          ),
        );
    }

    for (const row of toUpdate) {
      await tx
        .update(courseSubjects)
        .set({
          yearNumber: row.yearNumber,
          termNumber: row.termNumber,
          subjectCode: row.subjectCode,
          subjectName: row.subjectName,
          credits: row.credits,
          weeklyTheoryCount: row.weeklyTheoryCount,
          weeklyLabCount: row.weeklyLabCount,
          topics: row.topics,
        })
        .where(
          and(
            eq(courseSubjects.id, row.id),
            eq(courseSubjects.courseId, course.id),
            eq(courseSubjects.instituteId, ctx.institute.id),
          ),
        );
    }

    if (toInsert.length > 0) {
      await tx.insert(courseSubjects).values(toInsert);
    }

    const updatedSubjects = await tx
      .select()
      .from(courseSubjects)
      .where(
        and(
          eq(courseSubjects.courseId, course.id),
          eq(courseSubjects.instituteId, ctx.institute.id),
        ),
      )
      .orderBy(
        asc(courseSubjects.yearNumber),
        asc(courseSubjects.termNumber),
        asc(courseSubjects.id),
      );

    return {
      subjects: updatedSubjects,
      stats: {
        added: toInsert.length,
        updated: toUpdate.length,
        removed: toDeleteIds.length,
        total: updatedSubjects.length,
      },
    };
  });

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "CURRICULUM_INGESTED",
    entityType: "SUBJECT",
    entityLabel: `${course.courseId} · ${course.title}`,
    departmentId: course.instituteDepartmentId,
    details: `Ingested curriculum: ${result.stats.added} added, ${result.stats.updated} updated, ${result.stats.removed} removed (${result.stats.total} total)`,
  });

  return NextResponse.json({
    ok: true,
    subjects: result.subjects,
    stats: result.stats,
  });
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
      { error: "Institute must be validated to configure subjects." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.courses.manage) {
    return NextResponse.json(
      { error: "You do not have permission to configure course subjects." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateSubjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid subject details" },
      { status: 400 },
    );
  }

  const [existing] = await db
    .select()
    .from(courseSubjects)
    .where(
      and(
        eq(courseSubjects.id, parsed.data.subjectId),
        eq(courseSubjects.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  const [course] = await db
    .select()
    .from(courses)
    .where(
      and(
        eq(courses.id, existing.courseId),
        eq(courses.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!course) {
    return NextResponse.json({ error: "Course not found." }, { status: 404 });
  }

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  if (!canAccessDepartment(ctx, course.instituteDepartmentId, allDepts)) {
    return NextResponse.json(
      {
        error:
          "You do not have permission to configure subjects for this course.",
      },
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

  const [updated] = await db
    .update(courseSubjects)
    .set({
      yearNumber: parsed.data.yearNumber,
      termNumber: parsed.data.termNumber,
      subjectCode: parsed.data.subjectCode?.trim().toUpperCase() || null,
      subjectName: parsed.data.subjectName.trim(),
      credits: parsed.data.credits,
      weeklyTheoryCount: parsed.data.weeklyTheoryCount,
      weeklyLabCount: parsed.data.weeklyLabCount,
      topics: cleanTopics,
    })
    .where(
      and(
        eq(courseSubjects.id, existing.id),
        eq(courseSubjects.instituteId, ctx.institute.id),
      ),
    )
    .returning();

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "SUBJECT_UPDATED",
    entityType: "SUBJECT",
    entityLabel: updated.subjectCode
      ? `${updated.subjectCode} · ${updated.subjectName}`
      : updated.subjectName,
    departmentId: course.instituteDepartmentId,
    details: `Course ${course.courseId} · Year ${updated.yearNumber} · ${course.termType === "TRIMESTER" ? "Trimester" : "Semester"} ${updated.termNumber} (${updated.credits} credits)`,
  });

  return NextResponse.json({ ok: true, subject: updated });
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
      { error: "Institute must be validated to delete subjects." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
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
  }, { instituteId: ctx.institute.id });
}
