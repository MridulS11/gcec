import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courses, instituteDepartments, institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { formatCourseId } from "@/lib/id-generator";

const CourseSchema = z.object({
  courseCode: z.string().min(2).max(12),
  title: z.string().min(2).max(140),
  departmentId: z.number().int().positive(),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [institute] = await db
    .select()
    .from(institutes)
    .where(eq(institutes.ownerEmail, session.email))
    .limit(1);

  if (!institute || institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated by A2A Admin before adding courses." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid course details" }, { status: 400 });
  }

  const [dept] = await db
    .select()
    .from(instituteDepartments)
    .where(
      and(
        eq(instituteDepartments.id, parsed.data.departmentId),
        eq(instituteDepartments.instituteId, institute.id),
      ),
    )
    .limit(1);

  if (!dept) {
    return NextResponse.json({ error: "Department not found" }, { status: 404 });
  }

  const courseId = formatCourseId({
    instituteTag: institute.shortTag,
    courseCode: parsed.data.courseCode,
    year: 2000 + institute.academicYear,
  });

  const [created] = await db
    .insert(courses)
    .values({
      courseId,
      courseCode: parsed.data.courseCode.trim().toUpperCase(),
      title: parsed.data.title.trim(),
      instituteId: institute.id,
      instituteDepartmentId: dept.id,
      academicYear: institute.academicYear,
      isActive: true,
    })
    .returning();

  return NextResponse.json({ ok: true, course: created });
}
