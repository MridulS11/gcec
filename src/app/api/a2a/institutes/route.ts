import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";

async function ensureSeedInstitutes() {
  const existing = await db.select().from(institutes).limit(1);
  if (existing.length > 0) return;

  await db.insert(institutes).values([
    {
      instituteCode: "PC-USCASA-26",
      shortTag: "PC",
      name: "Princeton College",
      ownerEmail: "vc@pc-uscasa-26.edu",
      officialName: "Dr. Elena Vance",
      website: "https://princetoncollege.example.edu",
      address: "100 Capitol Mall, Sacramento, CA",
      countryCode: "US",
      stateCode: "CA",
      cityCode: "SA",
      academicYear: 26,
      validationStatus: "VALIDATED",
      documents: [
        {
          name: "State_Charter_Accreditation.pdf",
          sizeBytes: 1245000,
          mimeType: "application/pdf",
          url: "verified://gcec/institutes/State_Charter_Accreditation.pdf",
        },
      ],
      validatedAt: new Date(),
      isActive: true,
    },
    {
      instituteCode: "IITD-INDLDL-26",
      shortTag: "IITD",
      name: "Delhi Institute of Technology",
      ownerEmail: "registrar@dit.example.ac.in",
      officialName: "Prof. R. K. Verma",
      website: "https://dit.example.ac.in",
      address: "Hauz Khas, New Delhi",
      countryCode: "IN",
      stateCode: "DL",
      cityCode: "DL",
      academicYear: 26,
      validationStatus: "PENDING_VALIDATION",
      documents: [
        {
          name: "UGC_Recognition_Certificate.pdf",
          sizeBytes: 2150000,
          mimeType: "application/pdf",
          url: "pending-storage://gcec/institutes/UGC_Recognition_Certificate.pdf",
        },
      ],
      isActive: false,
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
  if (!ctx.isSuperAdmin && !ctx.permissions.institutes.view) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureSeedInstitutes();

  const all = await db
    .select()
    .from(institutes)
    .orderBy(desc(institutes.createdAt));

  return NextResponse.json({
    pending: all.filter((i) => i.validationStatus !== "VALIDATED"),
    validated: all.filter((i) => i.validationStatus === "VALIDATED"),
  });
}

const ValidateSchema = z.object({
  instituteId: z.number().int().positive(),
  action: z.enum(["VALIDATE"]),
});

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
  if (!ctx.isSuperAdmin && !ctx.permissions.institutes.manage) {
    return NextResponse.json(
      { error: "You do not have permission to validate institutes." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = ValidateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const [updated] = await db
    .update(institutes)
    .set({
      validationStatus: "VALIDATED",
      isActive: true,
      validatedAt: new Date(),
    })
    .where(eq(institutes.id, parsed.data.instituteId))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Institute not found" }, { status: 404 });
  }

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "INSTITUTE_VALIDATED",
    entityType: "INSTITUTE",
    entityLabel: `${updated.name} (${updated.instituteCode})`,
    departmentId: null,
    details: "Approved institute onboarding & unlocked operations",
  });

  return NextResponse.json({ ok: true, institute: updated });
}
