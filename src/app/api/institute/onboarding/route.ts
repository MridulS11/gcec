import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courses, instituteDepartments, institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { formatInstituteId } from "@/lib/id-generator";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const OnboardingSchema = z.object({
  name: z.string().min(2),
  shortTag: z.string().min(2).max(6),
  countryCode: z.string().length(2),
  stateCode: z.string().length(2),
  cityCode: z.string().length(2),
  website: z.string().optional(),
  registrarPhone: z.string().min(6, "Registrar office contact number is required"),
  address: z.string().min(4),
  documents: z
    .array(
      z.object({
        name: z.string().min(1),
        sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
        mimeType: z.string().min(1),
        url: z.string().min(1),
      }),
    )
    .min(1, "At least one verification document is required"),
});

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [institute] = await db
    .select()
    .from(institutes)
    .where(eq(institutes.ownerEmail, session.email))
    .limit(1);

  if (!institute) {
    return NextResponse.json({ institute: null, departments: [], courses: [] });
  }

  const depts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, institute.id));

  const instCourses = await db
    .select()
    .from(courses)
    .where(eq(courses.instituteId, institute.id));

  return NextResponse.json({
    institute,
    departments: depts,
    courses: instCourses,
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const existing = await db
    .select()
    .from(institutes)
    .where(eq(institutes.ownerEmail, session.email))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "Onboarding form already submitted for this account." },
      { status: 409 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = OnboardingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid onboarding form" },
      { status: 400 },
    );
  }

  const year = 2026;
  const instituteCode = formatInstituteId({
    instituteTag: parsed.data.shortTag,
    countryCode: parsed.data.countryCode,
    stateCode: parsed.data.stateCode,
    cityCode: parsed.data.cityCode,
    year,
  });

  const [created] = await db
    .insert(institutes)
    .values({
      instituteCode,
      shortTag: parsed.data.shortTag.trim().toUpperCase(),
      name: parsed.data.name.trim(),
      ownerEmail: session.email,
      officialName: session.name,
      registrarPhone: parsed.data.registrarPhone.trim(),
      website: parsed.data.website?.trim() || null,
      address: parsed.data.address.trim(),
      countryCode: parsed.data.countryCode.trim().toUpperCase(),
      stateCode: parsed.data.stateCode.trim().toUpperCase(),
      cityCode: parsed.data.cityCode.trim().toUpperCase(),
      academicYear: 26,
      validationStatus: "PENDING_VALIDATION",
      documents: parsed.data.documents,
      isActive: false,
    })
    .returning();

  return NextResponse.json({ ok: true, institute: created });
}
