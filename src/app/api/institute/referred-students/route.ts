import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { studentReferrals, studentSubmissions } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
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

  const baseCond = eq(studentReferrals.instituteId, ctx.institute.id);
  const searchCond = pattern
    ? or(
        ilike(studentSubmissions.fullName, pattern),
        ilike(studentSubmissions.applicantId, pattern),
        ilike(studentSubmissions.email, pattern),
        ilike(studentSubmissions.coursePreference, pattern),
        ilike(studentReferrals.courseTitle, pattern),
        ilike(studentReferrals.scholarshipTitle, pattern),
        ilike(studentReferrals.status, pattern),
      )
    : undefined;
  const whereClause = searchCond ? and(baseCond, searchCond) : baseCond;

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
      .where(whereClause)
      .orderBy(desc(studentReferrals.referredAt), desc(studentReferrals.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  return NextResponse.json({
    students: referralRows,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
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

  const [updated] = await db
    .update(studentReferrals)
    .set({
      status: "OFFERED",
      offeredAt: new Date(),
    })
    .where(
      and(
        eq(studentReferrals.id, parsed.data.referralId),
        eq(studentReferrals.instituteId, ctx.institute.id),
      ),
    )
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Referral record not found for this institute." },
      { status: 404 },
    );
  }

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
    departmentId: null,
    details: updated.scholarshipTitle
      ? `Extended admission offer with ${updated.scholarshipTitle} (${updated.scholarshipPercentage}%)`
      : "Extended admission offer",
  });

  return NextResponse.json({ ok: true, referral: updated });
}
