import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db, withDbRetry } from "@/db";
import { withSessionRls } from "@/db/rls";
import { courses, institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const sp = req.nextUrl.searchParams;
  const { page, pageSize, offset } = parsePaginationParams(sp, {
    defaultPageSize: 9,
  });
  const q = sp.get("q")?.trim().toLowerCase() ?? "";
  const courseFilter = sp.get("course")?.trim().toLowerCase() ?? "";
  const locationFilter = sp.get("location")?.trim().toLowerCase() ?? "";

  try {
    const { instRows, activeCourseRows } = await withDbRetry(async () => {
      const fetchedInsts = await db
        .select({
          id: institutes.id,
          instituteCode: institutes.instituteCode,
          name: institutes.name,
          photoUrl: institutes.photoUrl,
          description: institutes.description,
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
        .orderBy(asc(institutes.name), asc(institutes.id));

      const fetchedCourses = await db
        .select({
          instituteId: courses.instituteId,
          title: courses.title,
          courseCode: courses.courseCode,
          masterCourseId: courses.masterCourseId,
        })
        .from(courses)
        .where(eq(courses.isActive, true));

      return { instRows: fetchedInsts, activeCourseRows: fetchedCourses };
    });

    const coursesByInstitute = new Map<
      number,
      Array<{ title: string; courseCode: string; masterCourseId: number | null }>
    >();
    const uniqueCoursesSet = new Set<string>();
    const uniqueLocationsSet = new Set<string>();

    for (const c of activeCourseRows) {
      const list = coursesByInstitute.get(c.instituteId) ?? [];
      list.push({
        title: c.title,
        courseCode: c.courseCode,
        masterCourseId: c.masterCourseId,
      });
      coursesByInstitute.set(c.instituteId, list);
      uniqueCoursesSet.add(c.title);
    }

    for (const inst of instRows) {
      if (inst.country?.trim()) uniqueLocationsSet.add(inst.country.trim());
      if (inst.state?.trim()) uniqueLocationsSet.add(inst.state.trim());
      if (inst.city?.trim()) uniqueLocationsSet.add(inst.city.trim());
    }

    const enriched = instRows.map((inst) => {
      const instCourses = coursesByInstitute.get(inst.id) ?? [];
      return {
        ...inst,
        courseCount: instCourses.length,
        courseTitles: instCourses.map((c) => c.title),
      };
    });

    const filtered = enriched.filter((inst) => {
      if (q) {
        const haystack = [
          inst.name,
          inst.instituteCode,
          inst.city ?? "",
          inst.state ?? "",
          inst.country ?? "",
          inst.description ?? "",
          ...inst.courseTitles,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (courseFilter) {
        const hasCourse = inst.courseTitles.some(
          (t) => t.toLowerCase() === courseFilter,
        );
        if (!hasCourse) return false;
      }

      if (locationFilter) {
        const matchesLoc =
          (inst.country ?? "").trim().toLowerCase() === locationFilter ||
          (inst.state ?? "").trim().toLowerCase() === locationFilter ||
          (inst.city ?? "").trim().toLowerCase() === locationFilter;
        if (!matchesLoc) return false;
      }

      return true;
    });

    const paged = filtered.slice(offset, offset + pageSize);

    return NextResponse.json({
      institutes: paged.map((inst) => ({
        id: inst.id,
        instituteCode: inst.instituteCode,
        name: inst.name,
        photoUrl: inst.photoUrl,
        description: inst.description,
        city: inst.city,
        state: inst.state,
        country: inst.country,
        courseCount: inst.courseCount,
      })),
      pagination: buildPaginationMeta(page, pageSize, filtered.length),
      filterOptions: {
        courses: Array.from(uniqueCoursesSet).sort((a, b) => a.localeCompare(b)),
        locations: Array.from(uniqueLocationsSet).sort((a, b) =>
          a.localeCompare(b),
        ),
      },
    });
  } catch (err) {
    console.error("Failed to load student institutes:", err);
    return NextResponse.json(
      { error: "Unable to load institutes right now. Please try again." },
      { status: 503 },
    );
  }
  });
}
