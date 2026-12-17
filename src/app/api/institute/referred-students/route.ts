import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { studentReferrals, studentSubmissions } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({ students: [] });
  }

  if (!ctx.permissions.referredStudents.view) {
    return NextResponse.json(
      { error: "You do not have permission to view referred students." },
      { status: 403 },
    );
  }

  const referralRows = await db
    .select({
      referralId: studentReferrals.id,
      referralStatus: studentReferrals.status,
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
    .where(eq(studentReferrals.instituteId, ctx.institute.id))
    .orderBy(desc(studentReferrals.referredAt));

  // Fallback for legacy referredInstituteId rows not yet in student_referrals
  const legacyReferred = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.referredInstituteId, ctx.institute.id))
    .orderBy(desc(studentSubmissions.referredAt));

  const seenStudentIds = new Set(referralRows.map((r) => r.id));
  const combined = [...referralRows];

  for (const s of legacyReferred) {
    if (!seenStudentIds.has(s.id)) {
      combined.push({
        referralId: 0,
        referralStatus: "REFERRED",
        scholarshipTitle: null,
        scholarshipPercentage: null,
        referredAt: s.referredAt ?? s.createdAt,
        offeredAt: null,
        acceptedAt: null,
        id: s.id,
        applicantId: s.applicantId,
        fullName: s.fullName,
        email: s.email,
        personalInfo: (s.personalInfo as Record<string, string>) ?? {},
        meritCredentials:
          (s.meritCredentials as Record<string, unknown>) ?? {},
        coursePreference: s.coursePreference,
        subjectPreferences: Array.isArray(s.subjectPreferences)
          ? (s.subjectPreferences as string[])
          : [],
        educationalInfo:
          (s.educationalInfo as Record<string, string>) ?? {},
        appliedPreferences:
          (s.appliedPreferences as Record<string, unknown>) ?? {},
      });
    }
  }

  return NextResponse.json({ students: combined });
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
