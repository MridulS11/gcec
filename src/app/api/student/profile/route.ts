import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { studentSubmissions } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { formatApplicantId } from "@/lib/id-generator";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const StudentProfileSchema = z.object({
  personal: z.object({
    fullName: z.string().min(2),
    dateOfBirth: z.string().min(4),
    nationality: z.string().min(2),
    passportNo: z.string().min(4),
    phone: z.string().min(6),
  }),
  academic: z.object({
    qualificationLevel: z.enum(["SECONDARY_SCHOOL", "GRADUATION"]),
    institutionName: z.string().min(2),
    graduationYear: z.string().min(4),
    overallScore: z.string().min(1),
    subjects: z
      .array(
        z.object({
          subject: z.string().min(1),
          score: z.string().min(1),
        }),
      )
      .min(1, "Please add at least one opted subject and score"),
    transcript: z.object({
      name: z.string().min(1),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      mimeType: z.string().min(1),
      url: z.string().min(1),
    }),
  }),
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

  return NextResponse.json({ profile: profile ?? null });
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

  const { personal, academic } = parsed.data;
  const subjectNames = academic.subjects.map((s) => `${s.subject} (${s.score})`);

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
      meritCredentials: {
        qualificationLevel:
          academic.qualificationLevel === "SECONDARY_SCHOOL"
            ? "Secondary School"
            : "Graduation",
        overallScore: academic.overallScore.trim(),
        transcriptFile: academic.transcript.name,
      },
      educationalInfo: {
        qualificationLevel:
          academic.qualificationLevel === "SECONDARY_SCHOOL"
            ? "Secondary School"
            : "Graduation",
        institutionName: academic.institutionName.trim(),
        graduationYear: academic.graduationYear.trim(),
        overallScore: academic.overallScore.trim(),
        subjectsAndScores: subjectNames.join(", "),
        transcriptUrl: academic.transcript.url,
      },
      coursePreference: "Pending Course Selection",
      subjectPreferences: academic.subjects.map((s) => s.subject.trim()),
      institutePreferences: [],
    })
    .returning();

  return NextResponse.json({ ok: true, profile: created });
}
