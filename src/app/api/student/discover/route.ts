import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  courses,
  institutes,
  scholarships,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { ensureMasterCourses } from "@/lib/master-courses";

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [profile] = await db
      .select({
        id: studentSubmissions.id,
        isValidated: studentSubmissions.isValidated,
      })
      .from(studentSubmissions)
      .where(eq(studentSubmissions.email, session.email))
      .limit(1);

    if (!profile || !profile.isValidated) {
      return NextResponse.json(
        {
          error:
            "Your profile must be approved by A2A before exploring and applying.",
        },
        { status: 403 },
      );
    }

    const validatedInstitutes = await db
      .select({
        id: institutes.id,
        instituteCode: institutes.instituteCode,
        name: institutes.name,
        city: institutes.city,
        state: institutes.state,
        country: institutes.country,
      })
      .from(institutes)
      .where(
        and(
          eq(institutes.validationStatus, "VALIDATED"),
          eq(institutes.isActive, true),
        ),
      )
      .orderBy(asc(institutes.name));

    const instituteCourses = await db
      .select({
        id: courses.id,
        courseId: courses.courseId,
        courseCode: courses.courseCode,
        title: courses.title,
        masterCourseId: courses.masterCourseId,
        hasSpecialization: courses.hasSpecialization,
        specializationName: courses.specializationName,
        startYear: courses.startYear,
        instituteId: institutes.id,
        instituteName: institutes.name,
        instituteCode: institutes.instituteCode,
      })
      .from(courses)
      .innerJoin(institutes, eq(courses.instituteId, institutes.id))
      .where(
        and(
          eq(courses.isActive, true),
          eq(institutes.validationStatus, "VALIDATED"),
          eq(institutes.isActive, true),
        ),
      )
      .orderBy(asc(courses.title));

    const masterCourses = await ensureMasterCourses();

    const publishedScholarships = await db
      .select({
        id: scholarships.id,
        title: scholarships.title,
        percentage: scholarships.percentage,
        eligibleMasterCourseIds: scholarships.eligibleMasterCourseIds,
        eligibleInstituteIds: scholarships.eligibleInstituteIds,
      })
      .from(scholarships)
      .where(eq(scholarships.isPublished, true))
      .orderBy(desc(scholarships.createdAt));

    return NextResponse.json({
      institutes: validatedInstitutes,
      instituteCourses,
      masterCourses,
      scholarships: publishedScholarships,
    });
  } catch (err) {
    console.error("Failed to load student discovery catalog:", err);
    return NextResponse.json(
      { error: "Unable to load institutes, courses, and scholarships." },
      { status: 500 },
    );
  }
}
