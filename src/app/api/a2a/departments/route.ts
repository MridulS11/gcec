import { NextRequest, NextResponse } from "next/server";
import { asc, count, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import { a2aDepartments } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  ensureA2ASeedData,
  recordA2AActivity,
  resolveA2AContext,
} from "@/lib/a2a-rbac";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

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
  if (!ctx.isAuthorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureA2ASeedData();

  const { page, pageSize, offset, pattern, isPaginated } =
    parsePaginationParams(req.nextUrl.searchParams, { defaultPageSize: 10 });

  if (!isPaginated) {
    const departments = await db
      .select()
      .from(a2aDepartments)
      .orderBy(asc(a2aDepartments.name), asc(a2aDepartments.id));
    return NextResponse.json({ departments });
  }

  const whereClause = pattern
    ? or(
        ilike(a2aDepartments.name, pattern),
        ilike(a2aDepartments.code, pattern),
        ilike(a2aDepartments.regionOrCountryScope, pattern),
      )
    : undefined;

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(a2aDepartments).where(whereClause),
    db
      .select()
      .from(a2aDepartments)
      .where(whereClause)
      .orderBy(asc(a2aDepartments.name), asc(a2aDepartments.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  const total = Number(totalRow?.total ?? 0);
  return NextResponse.json({
    departments: rows,
    pagination: buildPaginationMeta(page, pageSize, total),
  });
  });
}

const CreateDeptSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_]+$/, "Code must be alphanumeric or underscore"),
  name: z.string().trim().min(2).max(120),
  regionOrCountryScope: z.string().trim().max(120).optional(),
});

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
  if (!ctx.isSuperAdmin && !ctx.permissions.staff.manage) {
    return NextResponse.json(
      { error: "You do not have permission to create A2A departments." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateDeptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid department payload" },
      { status: 400 },
    );
  }

  const code = parsed.data.code.toUpperCase();

  try {
    const [created] = await db
      .insert(a2aDepartments)
      .values({
        code,
        name: parsed.data.name,
        regionOrCountryScope: parsed.data.regionOrCountryScope || null,
      })
      .returning();

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "A2A_DEPARTMENT_CREATED",
      entityType: "DEPARTMENT",
      entityLabel: `${created.name} (${created.code})`,
      departmentId: created.id,
      details: created.regionOrCountryScope
        ? `Scope: ${created.regionOrCountryScope}`
        : "Created A2A department",
    });

    return NextResponse.json({ ok: true, department: created });
  } catch (err) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: `Department code ${code} already exists.` },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Failed to create A2A department." },
      { status: 500 },
    );
  }
  });
}

const UpdateDeptSchema = z.object({
  departmentId: z.number().int().positive(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_]+$/, "Code must be alphanumeric or underscore"),
  name: z.string().trim().min(2).max(120),
  regionOrCountryScope: z.string().trim().max(120).nullable().optional(),
});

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
  if (!ctx.isSuperAdmin && !ctx.permissions.staff.manage) {
    return NextResponse.json(
      { error: "You do not have permission to edit A2A departments." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateDeptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid department payload" },
      { status: 400 },
    );
  }

  const code = parsed.data.code.toUpperCase();
  try {
    const [updated] = await db
      .update(a2aDepartments)
      .set({
        code,
        name: parsed.data.name,
        regionOrCountryScope: parsed.data.regionOrCountryScope || null,
      })
      .where(eq(a2aDepartments.id, parsed.data.departmentId))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Department not found." },
        { status: 404 },
      );
    }

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "A2A_DEPARTMENT_UPDATED",
      entityType: "DEPARTMENT",
      entityLabel: `${updated.name} (${updated.code})`,
      departmentId: updated.id,
      details: updated.regionOrCountryScope
        ? `Updated scope: ${updated.regionOrCountryScope}`
        : "Updated A2A department",
    });

    return NextResponse.json({ ok: true, department: updated });
  } catch (err) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: `Department code ${code} already exists.` },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Failed to update A2A department." },
      { status: 500 },
    );
  }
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
  if (!ctx.isSuperAdmin && !ctx.permissions.staff.manage) {
    return NextResponse.json(
      { error: "You do not have permission to delete A2A departments." },
      { status: 403 },
    );
  }

  const departmentId = Number(new URL(req.url).searchParams.get("departmentId"));
  if (!Number.isInteger(departmentId) || departmentId <= 0) {
    return NextResponse.json(
      { error: "Invalid departmentId" },
      { status: 400 },
    );
  }

  const [existing] = await db
    .select()
    .from(a2aDepartments)
    .where(eq(a2aDepartments.id, departmentId))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Department not found." },
      { status: 404 },
    );
  }

  await db.delete(a2aDepartments).where(eq(a2aDepartments.id, existing.id));

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "A2A_DEPARTMENT_DELETED",
    entityType: "DEPARTMENT",
    entityLabel: `${existing.name} (${existing.code})`,
    departmentId: null,
    details: "Deleted A2A department",
  });

  return NextResponse.json({ ok: true });
  });
}
