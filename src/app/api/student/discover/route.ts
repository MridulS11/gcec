import { NextRequest, NextResponse } from "next/server";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  courses,
  institutes,
  masterCourses,
  scholarships,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { ensureMasterCourses } from "@/lib/master-courses";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

function toIdArray(raw: unknown): number[] {
  return Array.isArray(raw)
    ? raw.filter((v): v is number => typeof v === "number")
    : [];
}

function buildScholarshipMatchSql(
  instituteId: number,
  masterCourseId: number | null,
): SQL {
  const instJson = JSON.stringify([instituteId]);
  const instCond = or(
    sql`jsonb_array_length(${scholarships.eligibleInstituteIds}) = 0`,
    sql`${scholarships.eligibleInstituteIds} @> ${instJson}::jsonb`,
  )!;

  if (masterCourseId !== null) {
    const mcJson = JSON.stringify([masterCourseId]);
    const mcCond = or(
      sql`jsonb_array_length(${scholarships.eligibleMasterCourseIds}) = 0`,
      sql`${scholarships.eligibleMasterCourseIds} @> ${mcJson}::jsonb`,
    )!;
    return and(eq(scholarships.isPublished, true), instCond, mcCond)!;
  }

  return and(
    eq(scholarships.isPublished, true),
    instCond,
    sql`jsonb_array_length(${scholarships.eligibleMasterCourseIds}) = 0`,
  )!;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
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

    const sp = req.nextUrl.searchParams;
    const entity = sp.get("entity");

    if (entity) {
      const { page, pageSize, offset, pattern } = parsePaginationParams(sp, {
        defaultPageSize: 10,
      });

      if (entity === "institutes") {
        const masterCourseIdParam = sp.get("masterCourseId");
        const courseCodeParam = sp.get("courseCode");

        // BY_COURSE Step 2: Institutes offering a selected course group
        if (masterCourseIdParam || courseCodeParam) {
          const conditions: SQL[] = [
            eq(courses.isActive, true),
            eq(institutes.validationStatus, "VALIDATED"),
            eq(institutes.isActive, true),
          ];
          if (masterCourseIdParam) {
            const parsedMcId = Number.parseInt(masterCourseIdParam, 10);
            if (Number.isFinite(parsedMcId) && parsedMcId > 0) {
              conditions.push(eq(courses.masterCourseId, parsedMcId));
            }
          } else if (courseCodeParam) {
            conditions.push(eq(courses.courseCode, courseCodeParam));
          }

          if (pattern) {
            conditions.push(
              or(
                ilike(institutes.name, pattern),
                ilike(institutes.instituteCode, pattern),
                ilike(courses.title, pattern),
                ilike(courses.courseCode, pattern),
              )!,
            );
          }

          const whereClause = and(...conditions);

          const [[totalRow], rows] = await Promise.all([
            db
              .select({ total: count() })
              .from(courses)
              .innerJoin(institutes, eq(courses.instituteId, institutes.id))
              .where(whereClause),
            db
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
              .where(whereClause)
              .orderBy(asc(institutes.name), asc(courses.title), asc(courses.id))
              .limit(pageSize)
              .offset(offset),
          ]);

          const publishedSch = await db
            .select({
              id: scholarships.id,
              eligibleMasterCourseIds: scholarships.eligibleMasterCourseIds,
              eligibleInstituteIds: scholarships.eligibleInstituteIds,
            })
            .from(scholarships)
            .where(eq(scholarships.isPublished, true));

          const items = rows.map((row) => {
            const matchingScholarshipCount = publishedSch.filter((s) => {
              const instIds = toIdArray(s.eligibleInstituteIds);
              const mcIds = toIdArray(s.eligibleMasterCourseIds);
              const instOk =
                instIds.length === 0 || instIds.includes(row.instituteId);
              const mcOk =
                mcIds.length === 0 ||
                (row.masterCourseId !== null &&
                  mcIds.includes(row.masterCourseId));
              return instOk && mcOk;
            }).length;
            return { ...row, matchingScholarshipCount };
          });

          return NextResponse.json({
            items,
            pagination: buildPaginationMeta(
              page,
              pageSize,
              Number(totalRow?.total ?? 0),
            ),
          });
        }

        // BY_INSTITUTE Step 1: Validated active institutes
        const baseCond = and(
          eq(institutes.validationStatus, "VALIDATED"),
          eq(institutes.isActive, true),
        )!;
        const searchCond = pattern
          ? or(
              ilike(institutes.name, pattern),
              ilike(institutes.instituteCode, pattern),
              ilike(institutes.city, pattern),
              ilike(institutes.state, pattern),
              ilike(institutes.country, pattern),
            )
          : undefined;
        const whereClause = searchCond ? and(baseCond, searchCond) : baseCond;

        const [[totalRow], rows] = await Promise.all([
          db.select({ total: count() }).from(institutes).where(whereClause),
          db
            .select({
              id: institutes.id,
              instituteCode: institutes.instituteCode,
              name: institutes.name,
              city: institutes.city,
              state: institutes.state,
              country: institutes.country,
            })
            .from(institutes)
            .where(whereClause)
            .orderBy(asc(institutes.name), asc(institutes.id))
            .limit(pageSize)
            .offset(offset),
        ]);

        const instIds = rows.map((r) => r.id);
        const courseCounts =
          instIds.length > 0
            ? await db
                .select({
                  instituteId: courses.instituteId,
                  cnt: count(),
                })
                .from(courses)
                .where(
                  and(
                    inArray(courses.instituteId, instIds),
                    eq(courses.isActive, true),
                  ),
                )
                .groupBy(courses.instituteId)
            : [];

        const countMap = new Map(
          courseCounts.map((c) => [c.instituteId, Number(c.cnt)]),
        );

        return NextResponse.json({
          items: rows.map((r) => ({
            ...r,
            activeCourseCount: countMap.get(r.id) ?? 0,
          })),
          pagination: buildPaginationMeta(
            page,
            pageSize,
            Number(totalRow?.total ?? 0),
          ),
        });
      }

      if (entity === "courses") {
        const instituteIdParam = sp.get("instituteId");

        // BY_INSTITUTE Step 2: Courses offered by a selected institute
        if (instituteIdParam) {
          const parsedInstId = Number.parseInt(instituteIdParam, 10);
          if (!Number.isFinite(parsedInstId) || parsedInstId <= 0) {
            return NextResponse.json({
              items: [],
              pagination: buildPaginationMeta(1, pageSize, 0),
            });
          }

          const conditions: SQL[] = [
            eq(courses.instituteId, parsedInstId),
            eq(courses.isActive, true),
            eq(institutes.validationStatus, "VALIDATED"),
            eq(institutes.isActive, true),
          ];

          if (pattern) {
            conditions.push(
              or(
                ilike(courses.title, pattern),
                ilike(courses.courseCode, pattern),
                ilike(courses.courseId, pattern),
                ilike(courses.specializationName, pattern),
              )!,
            );
          }

          const whereClause = and(...conditions);

          const [[totalRow], rows] = await Promise.all([
            db
              .select({ total: count() })
              .from(courses)
              .innerJoin(institutes, eq(courses.instituteId, institutes.id))
              .where(whereClause),
            db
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
              .where(whereClause)
              .orderBy(asc(courses.title), asc(courses.id))
              .limit(pageSize)
              .offset(offset),
          ]);

          const publishedSch = await db
            .select({
              id: scholarships.id,
              eligibleMasterCourseIds: scholarships.eligibleMasterCourseIds,
              eligibleInstituteIds: scholarships.eligibleInstituteIds,
            })
            .from(scholarships)
            .where(eq(scholarships.isPublished, true));

          const items = rows.map((row) => {
            const matchingScholarshipCount = publishedSch.filter((s) => {
              const instIds = toIdArray(s.eligibleInstituteIds);
              const mcIds = toIdArray(s.eligibleMasterCourseIds);
              const instOk =
                instIds.length === 0 || instIds.includes(row.instituteId);
              const mcOk =
                mcIds.length === 0 ||
                (row.masterCourseId !== null &&
                  mcIds.includes(row.masterCourseId));
              return instOk && mcOk;
            }).length;
            return { ...row, matchingScholarshipCount };
          });

          return NextResponse.json({
            items,
            pagination: buildPaginationMeta(
              page,
              pageSize,
              Number(totalRow?.total ?? 0),
            ),
          });
        }

        // BY_COURSE Step 1: Distinct offered course groups (master_course or code)
        const groupKeyExpr = sql<string>`CASE WHEN ${courses.masterCourseId} IS NOT NULL THEN 'mc-' || ${courses.masterCourseId}::text ELSE 'code-' || ${courses.courseCode} END`;
        const groupNameExpr = sql<string>`COALESCE(${masterCourses.name}, MIN(${courses.title}))`;
        const groupCodeExpr = sql<string>`COALESCE(${masterCourses.code}, MIN(${courses.courseCode}))`;

        const baseConds: SQL[] = [
          eq(courses.isActive, true),
          eq(institutes.validationStatus, "VALIDATED"),
          eq(institutes.isActive, true),
        ];

        if (pattern) {
          baseConds.push(
            or(
              ilike(courses.title, pattern),
              ilike(courses.courseCode, pattern),
              ilike(masterCourses.name, pattern),
              ilike(masterCourses.code, pattern),
            )!,
          );
        }

        const whereClause = and(...baseConds);

        const groupCountRows = await db
          .select({ groupKey: groupKeyExpr })
          .from(courses)
          .innerJoin(institutes, eq(courses.instituteId, institutes.id))
          .leftJoin(
            masterCourses,
            eq(courses.masterCourseId, masterCourses.id),
          )
          .where(whereClause)
          .groupBy(
            groupKeyExpr,
            courses.masterCourseId,
            masterCourses.name,
            masterCourses.code,
          );

        const total = groupCountRows.length;

        const groupRows = await db
          .select({
            groupKey: groupKeyExpr,
            masterCourseId: courses.masterCourseId,
            code: groupCodeExpr,
            name: groupNameExpr,
            instituteCount: count(),
          })
          .from(courses)
          .innerJoin(institutes, eq(courses.instituteId, institutes.id))
          .leftJoin(
            masterCourses,
            eq(courses.masterCourseId, masterCourses.id),
          )
          .where(whereClause)
          .groupBy(
            groupKeyExpr,
            courses.masterCourseId,
            masterCourses.name,
            masterCourses.code,
          )
          .orderBy(asc(groupNameExpr))
          .limit(pageSize)
          .offset(offset);

        return NextResponse.json({
          items: groupRows.map((g) => ({
            groupKey: g.groupKey,
            masterCourseId: g.masterCourseId,
            code: g.code,
            name: g.name,
            instituteCount: Number(g.instituteCount),
          })),
          pagination: buildPaginationMeta(page, pageSize, total),
        });
      }

      if (entity === "scholarships") {
        const instituteIdParam = sp.get("instituteId");
        const masterCourseIdParam = sp.get("masterCourseId");
        const hasTargetCombo = sp.has("instituteId");

        const conditions: SQL[] = [eq(scholarships.isPublished, true)];

        if (hasTargetCombo) {
          const parsedInstId = Number.parseInt(instituteIdParam ?? "", 10);
          const parsedMcId =
            masterCourseIdParam && masterCourseIdParam !== "null"
              ? Number.parseInt(masterCourseIdParam, 10)
              : null;

          if (Number.isFinite(parsedInstId) && parsedInstId > 0) {
            conditions.push(
              buildScholarshipMatchSql(
                parsedInstId,
                parsedMcId && Number.isFinite(parsedMcId) ? parsedMcId : null,
              ),
            );
          }
        }

        if (pattern) {
          conditions.push(
            or(
              ilike(scholarships.title, pattern),
              sql`CAST(${scholarships.percentage} AS TEXT) ILIKE ${pattern}`,
            )!,
          );
        }

        const whereClause = and(...conditions);

        const [[totalRow], rows] = await Promise.all([
          db.select({ total: count() }).from(scholarships).where(whereClause),
          db
            .select({
              id: scholarships.id,
              title: scholarships.title,
              percentage: scholarships.percentage,
              eligibleMasterCourseIds: scholarships.eligibleMasterCourseIds,
              eligibleInstituteIds: scholarships.eligibleInstituteIds,
            })
            .from(scholarships)
            .where(whereClause)
            .orderBy(desc(scholarships.createdAt), desc(scholarships.id))
            .limit(pageSize)
            .offset(offset),
        ]);

        // For BY_SCHOLARSHIP Step 1, attach eligiblePairCount
        let eligiblePairCounts: Map<number, number> | null = null;
        if (!hasTargetCombo && rows.length > 0) {
          const activeCourses = await db
            .select({
              instituteId: courses.instituteId,
              masterCourseId: courses.masterCourseId,
            })
            .from(courses)
            .innerJoin(institutes, eq(courses.instituteId, institutes.id))
            .where(
              and(
                eq(courses.isActive, true),
                eq(institutes.validationStatus, "VALIDATED"),
                eq(institutes.isActive, true),
              ),
            );

          eligiblePairCounts = new Map();
          for (const sch of rows) {
            const instIds = toIdArray(sch.eligibleInstituteIds);
            const mcIds = toIdArray(sch.eligibleMasterCourseIds);
            const cnt = activeCourses.filter((c) => {
              const instOk =
                instIds.length === 0 || instIds.includes(c.instituteId);
              const mcOk =
                mcIds.length === 0 ||
                (c.masterCourseId !== null &&
                  mcIds.includes(c.masterCourseId));
              return instOk && mcOk;
            }).length;
            eligiblePairCounts.set(sch.id, cnt);
          }
        }

        return NextResponse.json({
          items: rows.map((r) => ({
            ...r,
            eligiblePairCount: eligiblePairCounts?.get(r.id) ?? 0,
          })),
          pagination: buildPaginationMeta(
            page,
            pageSize,
            Number(totalRow?.total ?? 0),
          ),
        });
      }

      if (entity === "pairs") {
        const scholarshipIdParam = sp.get("scholarshipId");
        const parsedSchId = Number.parseInt(scholarshipIdParam ?? "", 10);
        if (!Number.isFinite(parsedSchId) || parsedSchId <= 0) {
          return NextResponse.json({
            items: [],
            pagination: buildPaginationMeta(1, pageSize, 0),
          });
        }

        const [sch] = await db
          .select()
          .from(scholarships)
          .where(
            and(
              eq(scholarships.id, parsedSchId),
              eq(scholarships.isPublished, true),
            ),
          )
          .limit(1);

        if (!sch) {
          return NextResponse.json({
            items: [],
            pagination: buildPaginationMeta(1, pageSize, 0),
          });
        }

        const instIds = toIdArray(sch.eligibleInstituteIds);
        const mcIds = toIdArray(sch.eligibleMasterCourseIds);

        const conditions: SQL[] = [
          eq(courses.isActive, true),
          eq(institutes.validationStatus, "VALIDATED"),
          eq(institutes.isActive, true),
        ];

        if (instIds.length > 0) {
          conditions.push(inArray(courses.instituteId, instIds));
        }
        if (mcIds.length > 0) {
          conditions.push(inArray(courses.masterCourseId, mcIds));
        }
        if (pattern) {
          conditions.push(
            or(
              ilike(courses.title, pattern),
              ilike(courses.courseCode, pattern),
              ilike(institutes.name, pattern),
              ilike(institutes.instituteCode, pattern),
            )!,
          );
        }

        const whereClause = and(...conditions);

        const [[totalRow], rows] = await Promise.all([
          db
            .select({ total: count() })
            .from(courses)
            .innerJoin(institutes, eq(courses.instituteId, institutes.id))
            .where(whereClause),
          db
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
            .where(whereClause)
            .orderBy(asc(courses.title), asc(institutes.name), asc(courses.id))
            .limit(pageSize)
            .offset(offset),
        ]);

        return NextResponse.json({
          items: rows,
          pagination: buildPaginationMeta(
            page,
            pageSize,
            Number(totalRow?.total ?? 0),
          ),
        });
      }
    }

    // Legacy fallback when no entity is specified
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

    const allMasterCourses = await ensureMasterCourses();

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
      masterCourses: allMasterCourses,
      scholarships: publishedScholarships,
    });
  } catch (err) {
    console.error("Failed to load student discovery catalog:", err);
    return NextResponse.json(
      { error: "Unable to load institutes, courses, and scholarships." },
      { status: 500 },
    );
  }
  });
}
