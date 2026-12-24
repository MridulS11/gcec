import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, ilike, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  courses,
  institutes,
  studentReferrals,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { deleteProcessedImageSetsByUrls } from "@/lib/cloudinary";
import { extractSectionImageUrls } from "@/lib/institute-sections";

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

export async function GET(req: NextRequest) {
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

  const statusParam = req.nextUrl.searchParams.get("status")?.toUpperCase();
  if (statusParam === "PENDING" || statusParam === "VALIDATED") {
    const { page, pageSize, offset, pattern } = parsePaginationParams(
      req.nextUrl.searchParams,
      { defaultPageSize: 10 },
    );
    const statusCond =
      statusParam === "VALIDATED"
        ? eq(institutes.validationStatus, "VALIDATED")
        : ne(institutes.validationStatus, "VALIDATED");

    const searchCond = pattern
      ? or(
          ilike(institutes.name, pattern),
          ilike(institutes.instituteCode, pattern),
          ilike(institutes.ownerEmail, pattern),
          ilike(institutes.officialName, pattern),
          ilike(institutes.address, pattern),
          ilike(institutes.city, pattern),
          ilike(institutes.state, pattern),
          ilike(institutes.country, pattern),
        )
      : undefined;

    const whereClause = searchCond ? and(statusCond, searchCond) : statusCond;

    const [[totalRow], [pendingRow], [validatedRow], rows] = await Promise.all([
      db.select({ total: count() }).from(institutes).where(whereClause),
      db
        .select({ total: count() })
        .from(institutes)
        .where(ne(institutes.validationStatus, "VALIDATED")),
      db
        .select({ total: count() })
        .from(institutes)
        .where(eq(institutes.validationStatus, "VALIDATED")),
      db
        .select()
        .from(institutes)
        .where(whereClause)
        .orderBy(desc(institutes.createdAt), desc(institutes.id))
        .limit(pageSize)
        .offset(offset),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return NextResponse.json({
      institutes: rows,
      pagination: buildPaginationMeta(page, pageSize, total),
      counts: {
        pending: Number(pendingRow?.total ?? 0),
        validated: Number(validatedRow?.total ?? 0),
      },
    });
  }

  const all = await db
    .select()
    .from(institutes)
    .orderBy(desc(institutes.createdAt), desc(institutes.id));

  return NextResponse.json({
    pending: all.filter((i) => i.validationStatus !== "VALIDATED"),
    validated: all.filter((i) => i.validationStatus === "VALIDATED"),
  });
}

const InstitutePatchSchema = z.union([
  z.object({
    instituteId: z.number().int().positive(),
    action: z.literal("VALIDATE"),
  }),
  z.object({
    instituteId: z.number().int().positive(),
    action: z.literal("MARK_REVIEW"),
    comment: z
      .string()
      .trim()
      .min(3, "Please provide a brief review comment for the institute.")
      .max(1000),
  }),
  z.object({
    instituteId: z.number().int().positive(),
    action: z.literal("TOGGLE_PAUSE"),
    isActive: z.boolean(),
  }),
  z.object({
    instituteId: z.number().int().positive(),
    action: z.literal("UPDATE"),
    name: z.string().trim().min(2).max(160),
    officialName: z.string().trim().max(120).optional().nullable(),
    registrarPhone: z.string().trim().max(40).optional().nullable(),
    website: z.string().trim().max(200).optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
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
  if (!ctx.isSuperAdmin && !ctx.permissions.institutes.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage institutes." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = InstitutePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request" },
      { status: 400 },
    );
  }

  if (parsed.data.action === "VALIDATE") {
    const [updated] = await db
      .update(institutes)
      .set({
        validationStatus: "VALIDATED",
        isActive: true,
        validatedAt: new Date(),
        reviewRequired: false,
        reviewComment: null,
        reviewMarkedAt: null,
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

  if (parsed.data.action === "MARK_REVIEW") {
    const [updated] = await db
      .update(institutes)
      .set({
        validationStatus: "PENDING_VALIDATION",
        isActive: false,
        validatedAt: null,
        reviewRequired: true,
        reviewComment: parsed.data.comment,
        reviewMarkedAt: new Date(),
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
      action: "INSTITUTE_MARKED_FOR_REVIEW",
      entityType: "INSTITUTE",
      entityLabel: `${updated.name} (${updated.instituteCode})`,
      departmentId: null,
      details: `Marked for review / re-application: ${parsed.data.comment}`,
    });

    return NextResponse.json({ ok: true, institute: updated });
  }

  if (parsed.data.action === "TOGGLE_PAUSE") {
    const [existing] = await db
      .select()
      .from(institutes)
      .where(eq(institutes.id, parsed.data.instituteId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Institute not found" }, { status: 404 });
    }
    if (existing.validationStatus !== "VALIDATED") {
      return NextResponse.json(
        { error: "Only validated institutes can be paused or resumed." },
        { status: 400 },
      );
    }

    const [updated] = await db
      .update(institutes)
      .set({ isActive: parsed.data.isActive })
      .where(eq(institutes.id, existing.id))
      .returning();

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: parsed.data.isActive ? "INSTITUTE_RESUMED" : "INSTITUTE_PAUSED",
      entityType: "INSTITUTE",
      entityLabel: `${updated.name} (${updated.instituteCode})`,
      departmentId: null,
      details: parsed.data.isActive
        ? "Resumed institute visibility and course operations"
        : "Paused institute visibility in student discovery",
    });

    return NextResponse.json({ ok: true, institute: updated });
  }

  const [updated] = await db
    .update(institutes)
    .set({
      name: parsed.data.name,
      officialName: parsed.data.officialName ?? null,
      registrarPhone: parsed.data.registrarPhone ?? null,
      website: parsed.data.website ?? null,
      address: parsed.data.address ?? null,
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
    action: "INSTITUTE_UPDATED",
    entityType: "INSTITUTE",
    entityLabel: `${updated.name} (${updated.instituteCode})`,
    departmentId: null,
    details: "Updated institute profile details",
  });

  return NextResponse.json({ ok: true, institute: updated });
}

export async function DELETE(req: NextRequest) {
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
      { error: "You do not have permission to delete institutes." },
      { status: 403 },
    );
  }

  const idParam = Number(new URL(req.url).searchParams.get("instituteId"));
  if (!Number.isInteger(idParam) || idParam <= 0) {
    return NextResponse.json({ error: "Invalid instituteId" }, { status: 400 });
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(institutes)
        .where(eq(institutes.id, idParam))
        .limit(1);

      if (!existing) {
        return { status: "NOT_FOUND" as const };
      }

      const [referralRows, submissionRows] = await Promise.all([
        tx
          .select({ id: studentReferrals.id })
          .from(studentReferrals)
          .where(eq(studentReferrals.instituteId, existing.id))
          .limit(1),
        tx
          .select({ id: studentSubmissions.id })
          .from(studentSubmissions)
          .where(eq(studentSubmissions.referredInstituteId, existing.id))
          .limit(1),
      ]);

      if (referralRows.length > 0 || submissionRows.length > 0) {
        return { status: "HAS_REFERRALS" as const };
      }

      await tx.delete(courses).where(eq(courses.instituteId, existing.id));
      await tx.delete(institutes).where(eq(institutes.id, existing.id));

      return { status: "DELETED" as const, existing };
    });

    if (result.status === "NOT_FOUND") {
      return NextResponse.json({ error: "Institute not found" }, { status: 404 });
    }

    if (result.status === "HAS_REFERRALS") {
      return NextResponse.json(
        {
          error:
            "Cannot delete institute because one or more students have been referred to it.",
        },
        { status: 409 },
      );
    }

    const { existing } = result;

    const imageUrlsToDelete = [
      existing.photoUrl,
      ...extractSectionImageUrls(existing.customSections),
    ].filter((u): u is string => typeof u === "string" && Boolean(u.trim()));
    if (imageUrlsToDelete.length > 0) {
      await deleteProcessedImageSetsByUrls(imageUrlsToDelete, [
        "gcec/institute/",
      ]);
    }

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "INSTITUTE_DELETED",
      entityType: "INSTITUTE",
      entityLabel: `${existing.name} (${existing.instituteCode})`,
      departmentId: null,
      details: "Permanently deleted institute and associated records",
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete institute failed:", err);
    return NextResponse.json(
      { error: "Unable to delete institute because active references exist." },
      { status: 409 },
    );
  }
}
