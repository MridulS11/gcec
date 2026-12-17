import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  institutes,
  studentReferrals,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { formatApplicantId } from "@/lib/id-generator";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const SubjectRowSchema = z.object({
  subject: z.string().min(1),
  score: z.string().min(1),
});

const TranscriptSchema = z.object({
  name: z.string().min(1),
  sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
  mimeType: z.string().min(1),
  url: z.string().min(1),
});

const StudentProfileSchema = z.object({
  personal: z.object({
    fullName: z.string().min(2),
    dateOfBirth: z.string().min(4),
    nationality: z.string().min(2),
    passportNo: z.string().min(4),
    phone: z.string().min(6),
  }),
  secondarySchool: z.object({
    institutionName: z.string().min(2),
    passingYear: z.string().min(4),
    overallScore: z.string().min(1),
    subjects: z
      .array(SubjectRowSchema)
      .min(1, "Please add at least one secondary school subject and score"),
    transcript: TranscriptSchema,
  }),
  graduation: z
    .object({
      degreeName: z.string().min(2),
      institutionName: z.string().min(2),
      graduationYear: z.string().min(4),
      overallScore: z.string().min(1),
      subjects: z
        .array(SubjectRowSchema)
        .min(1, "Please add at least one graduation subject and score"),
      transcript: TranscriptSchema,
    })
    .optional(),
});

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [profile] = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.email, session.email))
    .limit(1);

  if (!profile) {
    return NextResponse.json({
      profile: null,
      referrals: [],
      applicationStatus: null,
    });
  }

  const referrals = await db
    .select({
      id: studentReferrals.id,
      instituteId: studentReferrals.instituteId,
      instituteName: institutes.name,
      instituteCode: institutes.instituteCode,
      scholarshipTitle: studentReferrals.scholarshipTitle,
      scholarshipPercentage: studentReferrals.scholarshipPercentage,
      status: studentReferrals.status,
      referredAt: studentReferrals.referredAt,
      offeredAt: studentReferrals.offeredAt,
      acceptedAt: studentReferrals.acceptedAt,
    })
    .from(studentReferrals)
    .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
    .where(eq(studentReferrals.studentId, profile.id))
    .orderBy(desc(studentReferrals.referredAt));

  let applicationStatus:
    | "PENDING"
    | "VERIFIED"
    | "REFERRED"
    | "OFFERED"
    | "ACCEPTED" = profile.isValidated ? "VERIFIED" : "PENDING";

  if (profile.isValidated && referrals.length > 0) {
    if (referrals.some((r) => r.status === "ACCEPTED")) {
      applicationStatus = "ACCEPTED";
    } else if (referrals.some((r) => r.status === "OFFERED")) {
      applicationStatus = "OFFERED";
    } else {
      applicationStatus = "REFERRED";
    }
  }

  return NextResponse.json({
    profile,
    referrals,
    applicationStatus,
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const existing = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.email, session.email))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "Student profile already submitted." },
      { status: 409 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = StudentProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid student form" },
      { status: 400 },
    );
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(studentSubmissions);

  const applicantId = formatApplicantId({
    year: 2026,
    courseCode: "GEN",
    globalSequence: (count ?? 0) + 1,
  });

  const { personal, secondarySchool, graduation } = parsed.data;
  const secondarySubjectNames = secondarySchool.subjects.map(
    (s) => `${s.subject.trim()} (${s.score.trim()})`,
  );

  const meritCredentials: Record<string, string> = {
    secondaryOverallScore: secondarySchool.overallScore.trim(),
    secondaryTranscript: secondarySchool.transcript.name,
  };

  const educationalInfo: Record<string, string> = {
    secondarySchool: secondarySchool.institutionName.trim(),
    secondaryPassingYear: secondarySchool.passingYear.trim(),
    secondaryOverallScore: secondarySchool.overallScore.trim(),
    secondarySubjects: secondarySubjectNames.join(", "),
    secondaryTranscriptUrl: secondarySchool.transcript.url,
  };

  const allSubjectPrefs = new Set(
    secondarySchool.subjects.map((s) => s.subject.trim()),
  );

  if (graduation) {
    const gradSubjectNames = graduation.subjects.map(
      (s) => `${s.subject.trim()} (${s.score.trim()})`,
    );
    meritCredentials.graduationDegree = graduation.degreeName.trim();
    meritCredentials.graduationOverallScore = graduation.overallScore.trim();
    meritCredentials.graduationTranscript = graduation.transcript.name;

    educationalInfo.graduationDegree = graduation.degreeName.trim();
    educationalInfo.graduationInstitution = graduation.institutionName.trim();
    educationalInfo.graduationYear = graduation.graduationYear.trim();
    educationalInfo.graduationOverallScore = graduation.overallScore.trim();
    educationalInfo.graduationSubjects = gradSubjectNames.join(", ");
    educationalInfo.graduationTranscriptUrl = graduation.transcript.url;

    for (const s of graduation.subjects) {
      allSubjectPrefs.add(s.subject.trim());
    }
  }

  const [created] = await db
    .insert(studentSubmissions)
    .values({
      applicantId,
      fullName: personal.fullName.trim(),
      email: session.email,
      isValidated: false,
      personalInfo: {
        nationality: personal.nationality.trim(),
        passportNo: personal.passportNo.trim(),
        dateOfBirth: personal.dateOfBirth,
        phone: personal.phone.trim(),
      },
      meritCredentials,
      educationalInfo,
      coursePreference: "Pending Course Selection",
      subjectPreferences: Array.from(allSubjectPrefs),
      institutePreferences: [],
    })
    .returning();

  return NextResponse.json({ ok: true, profile: created });
}

const AcceptOfferSchema = z.object({
  action: z.literal("ACCEPT_OFFER"),
  referralId: z.number().int().positive(),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = AcceptOfferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const [profile] = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.email, session.email))
    .limit(1);

  if (!profile) {
    return NextResponse.json(
      { error: "Student profile not found." },
      { status: 404 },
    );
  }

  const [accepted] = await db
    .update(studentReferrals)
    .set({
      status: "ACCEPTED",
      acceptedAt: new Date(),
    })
    .where(
      and(
        eq(studentReferrals.id, parsed.data.referralId),
        eq(studentReferrals.studentId, profile.id),
        eq(studentReferrals.status, "OFFERED"),
      ),
    )
    .returning();

  if (!accepted) {
    return NextResponse.json(
      { error: "No pending admission offer found to accept." },
      { status: 404 },
    );
  }

  // Mark any other offers for this student as DECLINED
  await db
    .update(studentReferrals)
    .set({ status: "DECLINED" })
    .where(
      and(
        eq(studentReferrals.studentId, profile.id),
        eq(studentReferrals.status, "OFFERED"),
        ne(studentReferrals.id, accepted.id),
      ),
    );

  return NextResponse.json({ ok: true, referral: accepted });
}
