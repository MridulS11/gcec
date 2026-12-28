import { NextRequest, NextResponse } from "next/server";
import { asc, count, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withRlsContext, withSessionRls } from "@/db/rls";
import { masterCourses } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { ensureMasterCourses } from "@/lib/master-courses";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

const AddMasterCourseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Za-z0-9]+$/, "Course code must be alphanumeric"),
  name: z.string().trim().min(3).max(140),
  level: z
    .enum(["UNDERGRADUATE", "POSTGRADUATE", "DIPLOMA", "DOCTORAL"])
    .default("UNDERGRADUATE"),
});

export async function GET(req: NextRequest) {
  const { page, pageSize, offset, pattern, isPaginated } =
    parsePaginationParams(req.nextUrl.searchParams, { defaultPageSize: 10 });

  return withRlsContext({ mode: "public_read" }, async () => {
    if (!isPaginated) {
      const list = await ensureMasterCourses();
      return NextResponse.json({ masterCourses: list });
    }

    await ensureMasterCourses();

    const whereClause = pattern
      ? or(
          ilike(masterCourses.name, pattern),
          ilike(masterCourses.code, pattern),
          ilike(masterCourses.level, pattern),
        )
      : undefined;

    const [[totalRow], rows] = await Promise.all([
      db.select({ total: count() }).from(masterCourses).where(whereClause),
      db
        .select()
        .from(masterCourses)
        .where(whereClause)
        .orderBy(asc(masterCourses.name), asc(masterCourses.id))
        .limit(pageSize)
        .offset(offset),
    ]);

    const total = Number(totalRow?.total ?? 0);
    return NextResponse.json({
      masterCourses: rows,
      pagination: buildPaginationMeta(page, pageSize, total),
    });
  });
}

export async function POST(req: NextRequest) {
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
      { error: "You do not have permission to add master courses." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = AddMasterCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid master course" },
      { status: 400 },
    );
  }

  const code = parsed.data.code.toUpperCase();
  const name = parsed.data.name;

  try {
    return await withSessionRls(session, async () => {
      const [created] = await db
        .insert(masterCourses)
        .values({
          code,
          name,
          level: parsed.data.level,
        })
        .returning();

      await recordA2AActivity({
        actorEmail: session.email,
        actorName: ctx.staff?.fullName ?? session.name,
        actorStaffCode: ctx.staff?.staffCode ?? null,
        action: "MASTER_COURSE_ADDED",
        entityType: "MASTER_COURSE",
        entityLabel: `${created.name} (${created.code})`,
        departmentId: null,
        details: `Added ${created.level} course to standardized catalog`,
      });

      return NextResponse.json({ ok: true, masterCourse: created });
    });
  } catch (err) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: `Master course code ${code} already exists.` },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Failed to add master course." },
      { status: 500 },
    );
  }
}

const UpdateMasterCourseSchema = z.object({
  masterCourseId: z.number().int().positive(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Za-z0-9]+$/, "Course code must be alphanumeric"),
  name: z.string().trim().min(3).max(140),
  level: z.enum(["UNDERGRADUATE", "POSTGRADUATE", "DIPLOMA", "DOCTORAL"]),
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
      { error: "You do not have permission to edit master courses." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateMasterCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid master course" },
      { status: 400 },
    );
  }

  try {
    return await withSessionRls(session, async () => {
      const [updated] = await db
        .update(masterCourses)
        .set({
          code: parsed.data.code.toUpperCase(),
          name: parsed.data.name,
          level: parsed.data.level,
        })
        .where(eq(masterCourses.id, parsed.data.masterCourseId))
        .returning();

      if (!updated) {
        return NextResponse.json(
          { error: "Master course not found." },
          { status: 404 },
        );
      }

      await recordA2AActivity({
        actorEmail: session.email,
        actorName: ctx.staff?.fullName ?? session.name,
        actorStaffCode: ctx.staff?.staffCode ?? null,
        action: "MASTER_COURSE_UPDATED",
        entityType: "MASTER_COURSE",
        entityLabel: `${updated.name} (${updated.code})`,
        departmentId: null,
        details: `Updated master course (${updated.level})`,
      });

      return NextResponse.json({ ok: true, masterCourse: updated });
    });
  } catch (err) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: `Master course code ${parsed.data.code.toUpperCase()} already exists.` },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Failed to update master course." },
      { status: 500 },
    );
  }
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
      { error: "You do not have permission to delete master courses." },
      { status: 403 },
    );
  }

  const masterCourseId = Number(
    new URL(req.url).searchParams.get("masterCourseId"),
  );
  if (!Number.isInteger(masterCourseId) || masterCourseId <= 0) {
    return NextResponse.json(
      { error: "Invalid masterCourseId" },
      { status: 400 },
    );
  }

  return withSessionRls(session, async () => {
    const [existing] = await db
      .select()
      .from(masterCourses)
      .where(eq(masterCourses.id, masterCourseId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Master course not found." },
        { status: 404 },
      );
    }

    await db.delete(masterCourses).where(eq(masterCourses.id, existing.id));

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "MASTER_COURSE_DELETED",
      entityType: "MASTER_COURSE",
      entityLabel: `${existing.name} (${existing.code})`,
      departmentId: null,
      details: "Removed standardized master course from catalog",
    });

    return NextResponse.json({ ok: true });
  });
}
