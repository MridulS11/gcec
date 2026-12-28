import { NextRequest, NextResponse } from "next/server";
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import { courses, institutes, masterCourses, scholarships } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { formatScholarshipAmount } from "@/lib/scholarship-utils";

const CreateScholarshipSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).optional().nullable(),
    sponsor: z.string().trim().max(160).optional().nullable(),
    amountType: z.enum(["PERCENTAGE", "FLAT"]).default("PERCENTAGE"),
    percentage: z.number().int().min(0).max(100).default(0),
    flatAmount: z.number().finite().positive().max(100000000).optional().nullable(),
    flatCurrency: z.string().trim().min(3).max(8).optional().default("USD"),
    eligibleMasterCourseIds: z.array(z.number().int().positive()).default([]),
    eligibleInstituteIds: z.array(z.number().int().positive()).default([]),
    isPublished: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.amountType === "PERCENTAGE") {
      if (val.percentage < 1 || val.percentage > 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Percentage must be between 1 and 100.",
          path: ["percentage"],
        });
      }
    } else if (val.amountType === "FLAT") {
      if (!val.flatAmount || val.flatAmount <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Flat scholarship amount must be greater than 0.",
          path: ["flatAmount"],
        });
      }
    }
  });

const UpdateScholarshipSchema = z.object({
  scholarshipId: z.number().int().positive(),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  sponsor: z.string().trim().max(160).optional().nullable(),
  amountType: z.enum(["PERCENTAGE", "FLAT"]).optional(),
  percentage: z.number().int().min(0).max(100).optional(),
  flatAmount: z.number().finite().positive().max(100000000).optional().nullable(),
  flatCurrency: z.string().trim().min(3).max(8).optional(),
  eligibleMasterCourseIds: z.array(z.number().int().positive()).optional(),
  eligibleInstituteIds: z.array(z.number().int().positive()).optional(),
  isPublished: z.boolean().optional(),
});

async function validateInstituteCourseEligibility(
  masterCourseIds: number[],
  instituteIds: number[],
): Promise<string | null> {
  if (instituteIds.length === 0) {
    return null;
  }

  const rows = await db
    .select({ instituteId: courses.instituteId })
    .from(courses)
    .where(
      masterCourseIds.length > 0
        ? and(
            eq(courses.isActive, true),
            inArray(courses.instituteId, instituteIds),
            inArray(courses.masterCourseId, masterCourseIds),
          )
        : and(
            eq(courses.isActive, true),
            inArray(courses.instituteId, instituteIds),
            isNotNull(courses.masterCourseId),
          ),
    );

  const eligibleIds = new Set(rows.map((r) => r.instituteId));
  const ineligibleIds = instituteIds.filter((id) => !eligibleIds.has(id));
  if (ineligibleIds.length === 0) {
    return null;
  }

  const ineligibleRows = await db
    .select({
      id: institutes.id,
      name: institutes.name,
      instituteCode: institutes.instituteCode,
    })
    .from(institutes)
    .where(inArray(institutes.id, ineligibleIds));

  const labelMap = new Map(
    ineligibleRows.map((inst) => [
      inst.id,
      `${inst.name} (${inst.instituteCode})`,
    ]),
  );
  const labels = ineligibleIds
    .map((id) => labelMap.get(id) ?? `#${id}`)
    .join(", ");

  if (masterCourseIds.length > 0) {
    return `These institute(s) do not offer any of the selected courses: ${labels}.`;
  }
  return `These institute(s) have no active catalog courses yet: ${labels}.`;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(
    session.email,
    session.role,
    session.name,
  );
  if (
    !ctx.isSuperAdmin &&
    !ctx.permissions.scholarships.view &&
    !ctx.permissions.students.view
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { page, pageSize, offset, pattern, isPaginated } =
    parsePaginationParams(req.nextUrl.searchParams, { defaultPageSize: 10 });

  if (!isPaginated) {
    const list = await db
      .select()
      .from(scholarships)
      .orderBy(desc(scholarships.createdAt), desc(scholarships.id));

    return NextResponse.json({ scholarships: list });
  }

  let whereClause = undefined;
  if (pattern) {
    const [matchedCourses, matchedInsts] = await Promise.all([
      db
        .select({ id: masterCourses.id })
        .from(masterCourses)
        .where(
          or(ilike(masterCourses.name, pattern), ilike(masterCourses.code, pattern)),
        ),
      db
        .select({ id: institutes.id })
        .from(institutes)
        .where(
          or(
            ilike(institutes.name, pattern),
            ilike(institutes.instituteCode, pattern),
          ),
        ),
    ]);

    const conditions = [
      ilike(scholarships.title, pattern),
      ilike(scholarships.description, pattern),
      ilike(scholarships.sponsor, pattern),
      sql`CAST(${scholarships.percentage} AS TEXT) ILIKE ${pattern}`,
      sql`CAST(${scholarships.flatAmount} AS TEXT) ILIKE ${pattern}`,
    ];
    for (const c of matchedCourses) {
      conditions.push(
        sql`${scholarships.eligibleMasterCourseIds} @> ${JSON.stringify([c.id])}::jsonb`,
      );
    }
    for (const inst of matchedInsts) {
      conditions.push(
        sql`${scholarships.eligibleInstituteIds} @> ${JSON.stringify([inst.id])}::jsonb`,
      );
    }
    whereClause = or(...conditions);
  }

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(scholarships).where(whereClause),
    db
      .select()
      .from(scholarships)
      .where(whereClause)
      .orderBy(desc(scholarships.createdAt), desc(scholarships.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  const total = Number(totalRow?.total ?? 0);
  return NextResponse.json({
    scholarships: rows,
    pagination: buildPaginationMeta(page, pageSize, total),
  });
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(
    session.email,
    session.role,
    session.name,
  );
  if (!ctx.isSuperAdmin && !ctx.permissions.scholarships.manage) {
    return NextResponse.json(
      { error: "You do not have permission to publish scholarships." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateScholarshipSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid scholarship payload" },
      { status: 400 },
    );
  }

  const eligibilityError = await validateInstituteCourseEligibility(
    parsed.data.eligibleMasterCourseIds,
    parsed.data.eligibleInstituteIds,
  );
  if (eligibilityError) {
    return NextResponse.json({ error: eligibilityError }, { status: 400 });
  }

  const [created] = await db
    .insert(scholarships)
    .values({
      title: parsed.data.title,
      description: parsed.data.description?.trim() || null,
      sponsor: parsed.data.sponsor?.trim() || null,
      amountType: parsed.data.amountType,
      percentage:
        parsed.data.amountType === "PERCENTAGE" ? parsed.data.percentage : 0,
      flatAmount:
        parsed.data.amountType === "FLAT" ? parsed.data.flatAmount ?? null : null,
      flatCurrency: (parsed.data.flatCurrency || "USD").toUpperCase(),
      eligibleMasterCourseIds: parsed.data.eligibleMasterCourseIds,
      eligibleInstituteIds: parsed.data.eligibleInstituteIds,
      isPublished: parsed.data.isPublished,
      createdByEmail: session.email,
    })
    .returning();

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "SCHOLARSHIP_CREATED",
    entityType: "SCHOLARSHIP",
    entityLabel: `${created.title} (${formatScholarshipAmount(created)})`,
    departmentId: null,
    details: `${created.isPublished ? "Published" : "Saved as draft"} · ${parsed.data.eligibleMasterCourseIds.length} course(s) · ${parsed.data.eligibleInstituteIds.length} institute(s)`,
  });

  return NextResponse.json({ ok: true, scholarship: created });
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(
    session.email,
    session.role,
    session.name,
  );
  if (!ctx.isSuperAdmin && !ctx.permissions.scholarships.manage) {
    return NextResponse.json(
      { error: "You do not have permission to update scholarships." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateScholarshipSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload" },
      { status: 400 },
    );
  }

  const [existing] = await db
    .select()
    .from(scholarships)
    .where(eq(scholarships.id, parsed.data.scholarshipId))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Scholarship not found." },
      { status: 404 },
    );
  }

  const toNumberArray = (val: unknown): number[] =>
    Array.isArray(val)
      ? val.filter((item): item is number => typeof item === "number")
      : [];

  const nextCourseIds =
    parsed.data.eligibleMasterCourseIds ??
    toNumberArray(existing.eligibleMasterCourseIds);
  const nextInstIds =
    parsed.data.eligibleInstituteIds ??
    toNumberArray(existing.eligibleInstituteIds);

  if (
    parsed.data.eligibleMasterCourseIds !== undefined ||
    parsed.data.eligibleInstituteIds !== undefined
  ) {
    const eligibilityError = await validateInstituteCourseEligibility(
      nextCourseIds,
      nextInstIds,
    );
    if (eligibilityError) {
      return NextResponse.json({ error: eligibilityError }, { status: 400 });
    }
  }

  const nextAmountType =
    parsed.data.amountType ?? (existing.amountType === "FLAT" ? "FLAT" : "PERCENTAGE");
  const nextPercentage =
    nextAmountType === "PERCENTAGE"
      ? (parsed.data.percentage ?? existing.percentage)
      : 0;
  const nextFlatAmount =
    nextAmountType === "FLAT"
      ? (parsed.data.flatAmount !== undefined
          ? parsed.data.flatAmount
          : existing.flatAmount)
      : null;

  if (
    nextAmountType === "PERCENTAGE" &&
    (nextPercentage < 1 || nextPercentage > 100)
  ) {
    return NextResponse.json(
      { error: "Percentage must be between 1 and 100." },
      { status: 400 },
    );
  }
  if (nextAmountType === "FLAT" && (!nextFlatAmount || nextFlatAmount <= 0)) {
    return NextResponse.json(
      { error: "Flat scholarship amount must be greater than 0." },
      { status: 400 },
    );
  }

  const [updated] = await db
    .update(scholarships)
    .set({
      title: parsed.data.title ?? existing.title,
      description:
        parsed.data.description !== undefined
          ? parsed.data.description?.trim() || null
          : existing.description,
      sponsor:
        parsed.data.sponsor !== undefined
          ? parsed.data.sponsor?.trim() || null
          : existing.sponsor,
      amountType: nextAmountType,
      percentage: nextPercentage,
      flatAmount: nextFlatAmount,
      flatCurrency: (
        parsed.data.flatCurrency ??
        existing.flatCurrency ??
        "USD"
      ).toUpperCase(),
      eligibleMasterCourseIds: nextCourseIds,
      eligibleInstituteIds: nextInstIds,
      isPublished:
        parsed.data.isPublished !== undefined
          ? parsed.data.isPublished
          : existing.isPublished,
      updatedAt: new Date(),
    })
    .where(eq(scholarships.id, existing.id))
    .returning();

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "SCHOLARSHIP_UPDATED",
    entityType: "SCHOLARSHIP",
    entityLabel: `${updated.title} (${formatScholarshipAmount(updated)})`,
    departmentId: null,
    details: `Status: ${updated.isPublished ? "Published" : "Draft"}`,
  });

  return NextResponse.json({ ok: true, scholarship: updated });
  });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(
    session.email,
    session.role,
    session.name,
  );
  if (!ctx.isSuperAdmin && !ctx.permissions.scholarships.manage) {
    return NextResponse.json(
      { error: "You do not have permission to delete scholarships." },
      { status: 403 },
    );
  }

  const scholarshipId = Number(req.nextUrl.searchParams.get("scholarshipId"));
  if (!Number.isInteger(scholarshipId) || scholarshipId <= 0) {
    return NextResponse.json(
      { error: "Valid scholarshipId is required." },
      { status: 400 },
    );
  }

  const [deleted] = await db
    .delete(scholarships)
    .where(eq(scholarships.id, scholarshipId))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Scholarship not found." },
      { status: 404 },
    );
  }

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "SCHOLARSHIP_DELETED",
    entityType: "SCHOLARSHIP",
    entityLabel: `${deleted.title} (${deleted.percentage}%)`,
    departmentId: null,
    details: "Deleted scholarship scheme",
  });

  return NextResponse.json({ ok: true });
  });
}
