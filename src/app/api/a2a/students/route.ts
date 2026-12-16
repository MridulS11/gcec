import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { institutes, studentSubmissions } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";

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
      coursePreference: "BE in Artificial Intelligence (BEAI)",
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
      coursePreference: "M.S. in Computer Science (MSCS)",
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

  return NextResponse.json({
    pending: allStudents.filter((s) => !s.isValidated),
    validated: allStudents.filter((s) => s.isValidated),
    validatedInstitutes,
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
    instituteId: z.number().int().positive(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action payload" }, { status: 400 });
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
    return NextResponse.json({ ok: true, student: updated });
  }

  const [inst] = await db
    .select()
    .from(institutes)
    .where(eq(institutes.id, parsed.data.instituteId))
    .limit(1);

  if (!inst || inst.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Target institute must be validated before referral." },
      { status: 400 },
    );
  }

  const [updated] = await db
    .update(studentSubmissions)
    .set({
      referredInstituteId: inst.id,
      referredAt: new Date(),
    })
    .where(eq(studentSubmissions.id, parsed.data.studentId))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, student: updated });
}
