import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  institutes,
  scholarships,
  studentReferrals,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";

async function ensureSeedStudents() {
  const existing = await db.select().from(studentSubmissions).limit(1);
  if (existing.length > 0) return;

  await db.insert(studentSubmissions).values([
    {
      applicantId: "26-BEAI-000001",
      fullName: "Aarav Mehta",
      email: "student@demo.gcec.org",
      isValidated: false,
      personalInfo: {
        nationality: "Nepal",
        passportNo: "NP-8842109",
        dateOfBirth: "2006-04-12",
        phone: "+977-9801234567",
      },
      meritCredentials: {
        qualifyingExam: "Higher Secondary (Grade 12)",
        gpaOrPercentage: "96.4% (Distinction)",
        meritRank: "Top 1% National Merit",
        certificateRef: "NEB-2025-MERIT-991",
      },
      educationalInfo: {
        secondarySchool: "Kathmandu Model Secondary School",
        graduationYear: "2025",
        mathScore: "98/100",
        physicsScore: "95/100",
        englishProficiency: "IELTS 8.0",
      },
      coursePreference: "Bachelor of Technology (B.Tech) — AI",
      subjectPreferences: [
        "Machine Learning",
        "Neural Networks",
        "Computer Vision",
      ],
      institutePreferences: [
        "Princeton College (PC-USCASA-26)",
        "Delhi Institute of Technology (IITD-INDLDL-26)",
      ],
    },
    {
      applicantId: "26-MSCS-000002",
      fullName: "Nadia Al-Mansoor",
      email: "nadia.almansoor@example.org",
      isValidated: true,
      validatedAt: new Date(),
      personalInfo: {
        nationality: "Jordan",
        passportNo: "JO-4419201",
        dateOfBirth: "2002-09-19",
        phone: "+962-795551234",
      },
      meritCredentials: {
        qualifyingExam: "B.Sc. Computer Science",
        gpaOrPercentage: "3.92 / 4.00",
        meritRank: "Dean's Honors List",
        certificateRef: "JU-CS-2024-412",
      },
      educationalInfo: {
        university: "University of Jordan",
        graduationYear: "2024",
        capstone: "Distributed Federated Learning",
        englishProficiency: "TOEFL iBT 109",
      },
      coursePreference: "Master of Science in Computer Science (MSCS)",
      subjectPreferences: [
        "Distributed Systems",
        "Cloud Security",
        "Data Engineering",
      ],
      institutePreferences: ["Princeton College (PC-USCASA-26)"],
    },
  ]);
}

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveA2AContext(
    session.email,
    session.role,
    session.name,
  );
  if (!ctx.isSuperAdmin && !ctx.permissions.students.view) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureSeedStudents();

  const allStudents = await db
    .select()
    .from(studentSubmissions)
    .orderBy(desc(studentSubmissions.createdAt));
  const validatedInstitutes = await db
    .select({
      id: institutes.id,
      instituteCode: institutes.instituteCode,
      name: institutes.name,
    })
    .from(institutes)
    .where(eq(institutes.validationStatus, "VALIDATED"));
  const allReferrals = await db
    .select({
      id: studentReferrals.id,
      studentId: studentReferrals.studentId,
      instituteId: studentReferrals.instituteId,
      instituteName: institutes.name,
      instituteCode: institutes.instituteCode,
      scholarshipId: studentReferrals.scholarshipId,
      scholarshipTitle: studentReferrals.scholarshipTitle,
      scholarshipPercentage: studentReferrals.scholarshipPercentage,
      status: studentReferrals.status,
      referredAt: studentReferrals.referredAt,
      offeredAt: studentReferrals.offeredAt,
      acceptedAt: studentReferrals.acceptedAt,
    })
    .from(studentReferrals)
    .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
    .orderBy(desc(studentReferrals.referredAt));
  const publishedScholarships = await db
    .select()
    .from(scholarships)
    .where(eq(scholarships.isPublished, true))
    .orderBy(desc(scholarships.createdAt));

  const instMap = new Map(validatedInstitutes.map((i) => [i.id, i]));
  const referralsByStudent = new Map<
    number,
    (typeof allReferrals)[number][]
  >();
  for (const ref of allReferrals) {
    const list = referralsByStudent.get(ref.studentId) ?? [];
    list.push(ref);
    referralsByStudent.set(ref.studentId, list);
  }

  const enriched = allStudents.map((s) => {
    const refs = [...(referralsByStudent.get(s.id) ?? [])];
    // Include legacy referredInstituteId fallback if not already in student_referrals
    if (
      s.referredInstituteId &&
      !refs.some((r) => r.instituteId === s.referredInstituteId)
    ) {
      const inst = instMap.get(s.referredInstituteId);
      if (inst) {
        refs.push({
          id: -s.id,
          studentId: s.id,
          instituteId: inst.id,
          instituteName: inst.name,
          instituteCode: inst.instituteCode,
          scholarshipId: null,
          scholarshipTitle: null,
          scholarshipPercentage: null,
          status: "REFERRED",
          referredAt: s.referredAt ?? s.createdAt,
          offeredAt: null,
          acceptedAt: null,
        });
      }
    }

    let applicationStatus: "PENDING" | "VERIFIED" | "REFERRED" | "OFFERED" | "ACCEPTED" =
      s.isValidated ? "VERIFIED" : "PENDING";

    if (s.isValidated && refs.length > 0) {
      if (refs.some((r) => r.status === "ACCEPTED")) {
        applicationStatus = "ACCEPTED";
      } else if (refs.some((r) => r.status === "OFFERED")) {
        applicationStatus = "OFFERED";
      } else {
        applicationStatus = "REFERRED";
      }
    }

    const rawPrefs = s.appliedPreferences as
      | {
          institutes?: unknown[];
          courses?: unknown[];
          scholarships?: unknown[];
          appliedAt?: string | null;
        }
      | null
      | undefined;

    return {
      ...s,
      appliedPreferences: {
        institutes: Array.isArray(rawPrefs?.institutes)
          ? rawPrefs.institutes
          : [],
        courses: Array.isArray(rawPrefs?.courses) ? rawPrefs.courses : [],
        scholarships: Array.isArray(rawPrefs?.scholarships)
          ? rawPrefs.scholarships
          : [],
        appliedAt:
          typeof rawPrefs?.appliedAt === "string" ? rawPrefs.appliedAt : null,
      },
      referrals: refs,
      applicationStatus,
    };
  });

  return NextResponse.json({
    pending: enriched.filter((s) => !s.isValidated),
    validated: enriched.filter((s) => s.isValidated),
    validatedInstitutes,
    scholarships: publishedScholarships,
  });
}

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("VALIDATE"),
    studentId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("REFER"),
    studentId: z.number().int().positive(),
    instituteIds: z.array(z.number().int().positive()).min(1).optional(),
    instituteId: z.number().int().positive().optional(),
    scholarshipId: z.number().int().positive().nullable().optional(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveA2AContext(
    session.email,
    session.role,
    session.name,
  );
  if (!ctx.isSuperAdmin && !ctx.permissions.students.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage students." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid action payload" },
      { status: 400 },
    );
  }

  if (parsed.data.action === "VALIDATE") {
    const [updated] = await db
      .update(studentSubmissions)
      .set({ isValidated: true, validatedAt: new Date() })
      .where(eq(studentSubmissions.id, parsed.data.studentId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "STUDENT_VERIFIED",
      entityType: "STUDENT",
      entityLabel: `${updated.fullName} (${updated.applicantId})`,
      departmentId: null,
      details: "Approved student application and credentials",
    });

    return NextResponse.json({ ok: true, student: updated });
  }

  const targetIds =
    parsed.data.instituteIds && parsed.data.instituteIds.length > 0
      ? parsed.data.instituteIds
      : parsed.data.instituteId
        ? [parsed.data.instituteId]
        : [];

  if (targetIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one validated institute to refer." },
      { status: 400 },
    );
  }

  const [student] = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.id, parsed.data.studentId))
    .limit(1);

  if (!student || !student.isValidated) {
    return NextResponse.json(
      { error: "Student must be verified before referral." },
      { status: 400 },
    );
  }

  const targetInsts = await db
    .select()
    .from(institutes)
    .where(
      and(
        inArray(institutes.id, targetIds),
        eq(institutes.validationStatus, "VALIDATED"),
      ),
    );

  if (targetInsts.length === 0) {
    return NextResponse.json(
      { error: "No validated target institutes found." },
      { status: 400 },
    );
  }

  let scholarshipRow: typeof scholarships.$inferSelect | null = null;
  if (parsed.data.scholarshipId) {
    const [found] = await db
      .select()
      .from(scholarships)
      .where(eq(scholarships.id, parsed.data.scholarshipId))
      .limit(1);
    if (!found) {
      return NextResponse.json(
        { error: "Selected scholarship not found." },
        { status: 400 },
      );
    }
    scholarshipRow = found;
  }

  for (const inst of targetInsts) {
    await db
      .insert(studentReferrals)
      .values({
        studentId: student.id,
        instituteId: inst.id,
        scholarshipId: scholarshipRow?.id ?? null,
        scholarshipTitle: scholarshipRow?.title ?? null,
        scholarshipPercentage: scholarshipRow?.percentage ?? null,
        status: "REFERRED",
        referredByEmail: session.email,
      })
      .onConflictDoUpdate({
        target: [studentReferrals.studentId, studentReferrals.instituteId],
        set: {
          scholarshipId: scholarshipRow?.id ?? null,
          scholarshipTitle: scholarshipRow?.title ?? null,
          scholarshipPercentage: scholarshipRow?.percentage ?? null,
          referredByEmail: session.email,
        },
      });
  }

  const [updated] = await db
    .update(studentSubmissions)
    .set({
      referredInstituteId: targetInsts[0].id,
      referredAt: new Date(),
    })
    .where(eq(studentSubmissions.id, student.id))
    .returning();

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "STUDENT_REFERRED",
    entityType: "STUDENT",
    entityLabel: `${student.fullName} (${student.applicantId})`,
    departmentId: null,
    details: `Referred to ${targetInsts.map((i) => i.instituteCode).join(", ")}${
      scholarshipRow
        ? ` · Scholarship: ${scholarshipRow.title} (${scholarshipRow.percentage}%)`
        : ""
    }`,
  });

  return NextResponse.json({ ok: true, student: updated });
}
