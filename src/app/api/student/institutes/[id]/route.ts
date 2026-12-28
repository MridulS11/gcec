import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db, withDbRetry } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  courses,
  courseSubjects,
  instituteDepartments,
  institutes,
  scholarships,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const { id } = await context.params;
  const instituteId = Number(id);
  if (!Number.isInteger(instituteId) || instituteId <= 0) {
    return NextResponse.json({ error: "Invalid institute ID." }, { status: 400 });
  }

  try {
    const result = await withDbRetry(async () => {
      const [inst] = await db
        .select({
          id: institutes.id,
          instituteCode: institutes.instituteCode,
          shortTag: institutes.shortTag,
          name: institutes.name,
          photoUrl: institutes.photoUrl,
          description: institutes.description,
          customSections: institutes.customSections,
          website: institutes.website,
          registrarPhone: institutes.registrarPhone,
          address: institutes.address,
          city: institutes.city,
          state: institutes.state,
          country: institutes.country,
          pincode: institutes.pincode,
        })
        .from(institutes)
        .where(
          and(
            eq(institutes.id, instituteId),
            eq(institutes.validationStatus, "VALIDATED"),
            eq(institutes.isActive, true),
          ),
        )
        .limit(1);

      if (!inst) return null;

      const courseRows = await db
        .select({
          id: courses.id,
          courseId: courses.courseId,
          courseCode: courses.courseCode,
          title: courses.title,
          masterCourseId: courses.masterCourseId,
          hasSpecialization: courses.hasSpecialization,
          specializationName: courses.specializationName,
          startYear: courses.startYear,
          durationYears: courses.durationYears,
          termType: courses.termType,
          feeAmount: courses.feeAmount,
          feeCurrency: courses.feeCurrency,
          departmentName: instituteDepartments.name,
        })
        .from(courses)
        .leftJoin(
          instituteDepartments,
          eq(courses.instituteDepartmentId, instituteDepartments.id),
        )
        .where(
          and(eq(courses.instituteId, inst.id), eq(courses.isActive, true)),
        )
        .orderBy(asc(courses.title));

      const subjectRows = await db
        .select({
          id: courseSubjects.id,
          courseId: courseSubjects.courseId,
          yearNumber: courseSubjects.yearNumber,
          termNumber: courseSubjects.termNumber,
          subjectCode: courseSubjects.subjectCode,
          subjectName: courseSubjects.subjectName,
          credits: courseSubjects.credits,
          weeklyTheoryCount: courseSubjects.weeklyTheoryCount,
          weeklyLabCount: courseSubjects.weeklyLabCount,
          topics: courseSubjects.topics,
        })
        .from(courseSubjects)
        .where(eq(courseSubjects.instituteId, inst.id))
        .orderBy(
          asc(courseSubjects.yearNumber),
          asc(courseSubjects.termNumber),
          asc(courseSubjects.subjectName),
        );

      const allScholarships = await db
        .select({
          id: scholarships.id,
          title: scholarships.title,
          description: scholarships.description,
          sponsor: scholarships.sponsor,
          amountType: scholarships.amountType,
          percentage: scholarships.percentage,
          flatAmount: scholarships.flatAmount,
          flatCurrency: scholarships.flatCurrency,
          eligibleInstituteIds: scholarships.eligibleInstituteIds,
          eligibleMasterCourseIds: scholarships.eligibleMasterCourseIds,
        })
        .from(scholarships)
        .where(eq(scholarships.isPublished, true));

      return { inst, courseRows, subjectRows, allScholarships };
    });

    if (!result) {
      return NextResponse.json({ error: "Institute not found." }, { status: 404 });
    }

    const { inst, courseRows, subjectRows, allScholarships } = result;
    const instScholarships = allScholarships.filter((s) => {
      const ids = Array.isArray(s.eligibleInstituteIds)
        ? (s.eligibleInstituteIds as unknown[])
        : [];
      return ids.includes(inst.id);
    });

    return NextResponse.json({
      institute: inst,
      courses: courseRows,
      subjects: subjectRows,
      scholarships: instScholarships,
    });
  } catch (err) {
    console.error("Failed to load student institute detail:", err);
    return NextResponse.json(
      { error: "Unable to load institute details right now. Please try again." },
      { status: 503 },
    );
  }
  });
}
