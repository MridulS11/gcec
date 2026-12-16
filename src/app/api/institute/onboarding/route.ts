import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  courses,
  instituteDepartments,
  instituteInvitations,
  institutes,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  formatInstituteId,
  generateInstituteShortTag,
  generateTwoLetterCode,
} from "@/lib/id-generator";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const OnboardingSchema = z.object({
  name: z.string().min(2),
  country: z.string().min(2, "Country is required"),
  state: z.string().min(2, "State is required"),
  city: z.string().min(2, "City is required"),
  pincode: z.string().min(3, "Pincode / Postal code is required"),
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

async function resolveUniqueShortTag(name: string, academicYear: number): Promise<string> {
  const base = generateInstituteShortTag(name);
  const existing = await db
    .select({ shortTag: institutes.shortTag })
    .from(institutes)
    .where(eq(institutes.academicYear, academicYear));
  const used = new Set(existing.map((r) => r.shortTag.toUpperCase()));

  if (!used.has(base)) return base;

  const prefix = base.slice(0, 3);
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789") {
    const candidate = `${prefix}${ch}`.slice(0, 4);
    if (!used.has(candidate)) return candidate;
  }
  return base;
}

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let [institute] = await db
    .select()
    .from(institutes)
    .where(eq(institutes.ownerEmail, session.email))
    .limit(1);

  if (!institute) {
    const [acceptedInvite] = await db
      .select()
      .from(instituteInvitations)
      .where(
        and(
          eq(instituteInvitations.invitedEmail, session.email),
          eq(instituteInvitations.status, "ACCEPTED"),
        ),
      )
      .orderBy(desc(instituteInvitations.respondedAt))
      .limit(1);

    if (acceptedInvite) {
      const [invitedInst] = await db
        .select()
        .from(institutes)
        .where(eq(institutes.id, acceptedInvite.instituteId))
        .limit(1);
      institute = invitedInst;
    }
  }

  if (!institute) {
    return NextResponse.json({
      institute: null,
      departments: [],
      courses: [],
      invitations: [],
    });
  }

  const depts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, institute.id));

  const instCourses = await db
    .select()
    .from(courses)
    .where(eq(courses.instituteId, institute.id));

  const invites = await db
    .select()
    .from(instituteInvitations)
    .where(eq(instituteInvitations.instituteId, institute.id))
    .orderBy(desc(instituteInvitations.createdAt));

  return NextResponse.json({
    institute,
    departments: depts,
    courses: instCourses,
    invitations: invites,
  });
}

export async function POST(req: NextRequest) {
  try {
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
    const academicYear = 26;
    const shortTag = await resolveUniqueShortTag(parsed.data.name, academicYear);
    const countryCode = generateTwoLetterCode(parsed.data.country, true);
    const stateCode = generateTwoLetterCode(parsed.data.state);
    const cityCode = generateTwoLetterCode(parsed.data.city);
    const instituteCode = formatInstituteId({
      instituteTag: shortTag,
      countryCode,
      stateCode,
      cityCode,
      year,
    });

    const [created] = await db
      .insert(institutes)
      .values({
        instituteCode,
        shortTag,
        name: parsed.data.name.trim(),
        ownerEmail: session.email,
        officialName: session.name,
        registrarPhone: parsed.data.registrarPhone.trim(),
        website: parsed.data.website?.trim() || null,
        address: parsed.data.address.trim(),
        country: parsed.data.country.trim(),
        state: parsed.data.state.trim(),
        city: parsed.data.city.trim(),
        pincode: parsed.data.pincode.trim(),
        countryCode,
        stateCode,
        cityCode,
        academicYear,
        validationStatus: "PENDING_VALIDATION",
        documents: parsed.data.documents,
        isActive: false,
      })
      .returning();

    return NextResponse.json({ ok: true, institute: created });
  } catch (err) {
    const causeMsg = (err as { cause?: { message?: string } })?.cause?.message;
    const message = causeMsg
      ? `${causeMsg}`
      : err instanceof Error
        ? err.message
        : "Database error while onboarding institute.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
