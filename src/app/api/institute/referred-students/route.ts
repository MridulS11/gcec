import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  courses,
  instituteDepartments,
  studentReferrals,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  canAccessDepartment,
  getAccessibleDepartmentIds,
  isDepartmentScoped,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({
      students: [],
      pagination: buildPaginationMeta(1, 10, 0),
    });
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.referredStudents.view) {
    return NextResponse.json(
      { error: "You do not have permission to view referred students." },
      { status: 403 },
    );
  }

  // Sync any legacy referredInstituteId rows into student_referrals so SQL pagination is exact
  const legacyReferred = await db
    .select({
      id: studentSubmissions.id,
      referredAt: studentSubmissions.referredAt,
      createdAt: studentSubmissions.createdAt,
    })
    .from(studentSubmissions)
    .where(eq(studentSubmissions.referredInstituteId, ctx.institute.id));

  if (legacyReferred.length > 0) {
    await db
      .insert(studentReferrals)
      .values(
        legacyReferred.map((s) => ({
          studentId: s.id,
          instituteId: ctx.institute.id,
          status: "REFERRED",
          referredAt: s.referredAt ?? s.createdAt,
        })),
      )
      .onConflictDoNothing();
  }

  const { page, pageSize, offset, pattern, isPaginated } =
    parsePaginationParams(req.nextUrl.searchParams, { defaultPageSize: 10 });

  const conditions: SQL[] = [eq(studentReferrals.instituteId, ctx.institute.id)];

  if (isDepartmentScoped(ctx)) {
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    const accessibleDeptIds = getAccessibleDepartmentIds(ctx, allDepts);
    if (accessibleDeptIds.length === 0) {
      return isPaginated
        ? NextResponse.json({
            students: [],
            pagination: buildPaginationMeta(1, pageSize, 0),
          })
        : NextResponse.json({ students: [] });
    }
    conditions.push(inArray(courses.instituteDepartmentId, accessibleDeptIds));
  }

  if (pattern) {
    const searchCond = or(
      ilike(studentSubmissions.fullName, pattern),
      ilike(studentSubmissions.applicantId, pattern),
      ilike(studentSubmissions.email, pattern),
      ilike(studentSubmissions.coursePreference, pattern),
      ilike(studentReferrals.courseTitle, pattern),
      ilike(studentReferrals.scholarshipTitle, pattern),
      ilike(studentReferrals.status, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }
  const whereClause = and(...conditions);

  if (!isPaginated) {
    const referralRows = await db
      .select({
        referralId: studentReferrals.id,
        referralStatus: studentReferrals.status,
        courseCode: studentReferrals.courseCode,
        courseTitle: studentReferrals.courseTitle,
        scholarshipTitle: studentReferrals.scholarshipTitle,
        scholarshipPercentage: studentReferrals.scholarshipPercentage,
        referredAt: studentReferrals.referredAt,
        offeredAt: studentReferrals.offeredAt,
        acceptedAt: studentReferrals.acceptedAt,
        id: studentSubmissions.id,
        applicantId: studentSubmissions.applicantId,
        fullName: studentSubmissions.fullName,
        email: studentSubmissions.email,
        personalInfo: studentSubmissions.personalInfo,
        meritCredentials: studentSubmissions.meritCredentials,
        coursePreference: studentSubmissions.coursePreference,
        subjectPreferences: studentSubmissions.subjectPreferences,
        educationalInfo: studentSubmissions.educationalInfo,
        appliedPreferences: studentSubmissions.appliedPreferences,
      })
      .from(studentReferrals)
      .innerJoin(
        studentSubmissions,
        eq(studentReferrals.studentId, studentSubmissions.id),
      )
      .leftJoin(courses, eq(studentReferrals.courseId, courses.id))
      .where(whereClause)
      .orderBy(desc(studentReferrals.referredAt), desc(studentReferrals.id));

    return NextResponse.json({ students: referralRows });
  }

  const [[totalRow], referralRows] = await Promise.all([
    db
      .select({ total: count() })
      .from(studentReferrals)
      .innerJoin(
        studentSubmissions,
        eq(studentReferrals.studentId, studentSubmissions.id),
      )
      .leftJoin(courses, eq(studentReferrals.courseId, courses.id))
      .where(whereClause),
    db
      .select({
        referralId: studentReferrals.id,
        referralStatus: studentReferrals.status,
        courseCode: studentReferrals.courseCode,
        courseTitle: studentReferrals.courseTitle,
        scholarshipTitle: studentReferrals.scholarshipTitle,
        scholarshipPercentage: studentReferrals.scholarshipPercentage,
        referredAt: studentReferrals.referredAt,
        offeredAt: studentReferrals.offeredAt,
        acceptedAt: studentReferrals.acceptedAt,
        id: studentSubmissions.id,
        applicantId: studentSubmissions.applicantId,
        fullName: studentSubmissions.fullName,
        email: studentSubmissions.email,
        personalInfo: studentSubmissions.personalInfo,
        meritCredentials: studentSubmissions.meritCredentials,
        coursePreference: studentSubmissions.coursePreference,
        subjectPreferences: studentSubmissions.subjectPreferences,
        educationalInfo: studentSubmissions.educationalInfo,
        appliedPreferences: studentSubmissions.appliedPreferences,
      })
      .from(studentReferrals)
      .innerJoin(
        studentSubmissions,
        eq(studentReferrals.studentId, studentSubmissions.id),
      )
      .leftJoin(courses, eq(studentReferrals.courseId, courses.id))
      .where(whereClause)
      .orderBy(desc(studentReferrals.referredAt), desc(studentReferrals.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    students: referralRows,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
  }, { instituteId: ctx.institute.id });
}

const OfferSchema = z.object({
  referralId: z.number().int().positive(),
  action: z.enum(["EXTEND_OFFER"]),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to extend offers." },
      { status: 403 },
    );
  }

  return withSessionRls(session, async () => {
if (!ctx.permissions.referredStudents.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage referred students." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = OfferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid offer action payload" },
      { status: 400 },
    );
  }

  const [referral] = await db
    .select({
      id: studentReferrals.id,
      courseDepartmentId: courses.instituteDepartmentId,
    })
    .from(studentReferrals)
    .leftJoin(courses, eq(studentReferrals.courseId, courses.id))
    .where(
      and(
        eq(studentReferrals.id, parsed.data.referralId),
        eq(studentReferrals.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!referral) {
    return NextResponse.json(
      { error: "Referral record not found for this institute." },
      { status: 404 },
    );
  }

  if (isDepartmentScoped(ctx)) {
    const allDepts = await db
      .select({
        id: instituteDepartments.id,
        parentDepartmentId: instituteDepartments.parentDepartmentId,
      })
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    if (
      !referral.courseDepartmentId ||
      !canAccessDepartment(ctx, referral.courseDepartmentId, allDepts)
    ) {
      return NextResponse.json(
        {
          error:
            "You can only extend offers for students referred to courses in your assigned department.",
        },
        { status: 403 },
      );
    }
  }

  const [updated] = await db
    .update(studentReferrals)
    .set({
      status: "OFFERED",
      offeredAt: new Date(),
    })
    .where(
      and(
        eq(studentReferrals.id, referral.id),
        eq(studentReferrals.instituteId, ctx.institute.id),
      ),
    )
    .returning();

  const [student] = await db
    .select({
      fullName: studentSubmissions.fullName,
      applicantId: studentSubmissions.applicantId,
    })
    .from(studentSubmissions)
    .where(eq(studentSubmissions.id, updated.studentId))
    .limit(1);

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "OFFER_EXTENDED",
    entityType: "MEMBER",
    entityLabel: student
      ? `${student.fullName} (${student.applicantId})`
      : `Student #${updated.studentId}`,
    departmentId: referral.courseDepartmentId ?? null,
    details: updated.scholarshipTitle
      ? `Extended admission offer with ${updated.scholarshipTitle} (${updated.scholarshipPercentage}%)`
      : "Extended admission offer",
  });

  return NextResponse.json({ ok: true, referral: updated });
  }, { instituteId: ctx.institute.id });
}
