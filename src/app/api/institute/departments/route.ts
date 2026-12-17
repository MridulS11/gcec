import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { courses, instituteDepartments } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  canAccessDepartment,
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

const DeptItemSchema = z.object({
  code: z.string().min(2).max(16),
  name: z.string().min(2).max(120),
});

const DeptRequestSchema = z.union([
  z.object({
    parentDepartmentId: z.number().int().positive(),
    subDepartments: z.array(DeptItemSchema).min(1),
  }),
  z.object({
    code: z.string().min(2).max(16),
    name: z.string().min(2).max(120),
    parentDepartmentId: z.number().int().positive().nullable().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      {
        error:
          "Institute must be validated by A2A Admin before adding departments.",
      },
      { status: 403 },
    );
  }

  if (!ctx.permissions.departments.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage departments." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = DeptRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid department details" },
      { status: 400 },
    );
  }

  const parentId =
    "subDepartments" in parsed.data
      ? parsed.data.parentDepartmentId
      : (parsed.data.parentDepartmentId ?? null);

  if (parentId !== null) {
    const allDepts = await db
      .select()
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

    const parent = allDepts.find((d) => d.id === parentId);
    if (!parent) {
      return NextResponse.json(
        { error: "Parent department not found for this institute." },
        { status: 404 },
      );
    }

    if (!canAccessDepartment(ctx, parent.id, allDepts)) {
      return NextResponse.json(
        { error: "You do not have access to this parent department." },
        { status: 403 },
      );
    }
  }

  try {
    if ("subDepartments" in parsed.data) {
      const values = parsed.data.subDepartments.map((sub) => ({
        instituteId: ctx.institute.id,
        parentDepartmentId: parentId,
        code: sub.code.trim().toUpperCase(),
        name: sub.name.trim(),
      }));

      const created = await db
        .insert(instituteDepartments)
        .values(values)
        .returning();

      await recordInstituteActivity({
        instituteId: ctx.institute.id,
        actorEmail: session.email,
        actorName: ctx.member?.fullName ?? session.name,
        actorMemberCode: ctx.member?.memberCode ?? null,
        action: "SUB_DEPARTMENTS_ADDED",
        entityType: "DEPARTMENT",
        entityLabel: created.map((d) => `${d.name} (${d.code})`).join(", "),
        departmentId: parentId,
        details: `Added ${created.length} sub-department(s) under parent ID ${parentId}`,
      });

      return NextResponse.json({ ok: true, departments: created });
    }

    const [created] = await db
      .insert(instituteDepartments)
      .values({
        instituteId: ctx.institute.id,
        parentDepartmentId: parentId,
        code: parsed.data.code.trim().toUpperCase(),
        name: parsed.data.name.trim(),
      })
      .returning();

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: session.email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: "DEPARTMENT_CREATED",
      entityType: "DEPARTMENT",
      entityLabel: `${created.name} (${created.code})`,
      departmentId: created.id,
      details: parentId
        ? `Created sub-department under parent ID ${parentId}`
        : "Created top-level department",
    });

    return NextResponse.json({ ok: true, department: created });
  } catch (err) {
    const causeMsg = (err as { cause?: { message?: string } })?.cause?.message;
    return NextResponse.json(
      {
        error:
          causeMsg && causeMsg.toLowerCase().includes("duplicate")
            ? "A department or sub-department with that code already exists."
            : causeMsg || "Failed to save department(s).",
      },
      { status: 409 },
    );
  }
}

const UpdateInstDeptSchema = z.object({
  departmentId: z.number().int().positive(),
  code: z.string().trim().min(2).max(16),
  name: z.string().trim().min(2).max(120),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to update departments." },
      { status: 403 },
    );
  }

  if (!ctx.permissions.departments.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage departments." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateInstDeptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid department details" },
      { status: 400 },
    );
  }

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  const target = allDepts.find((d) => d.id === parsed.data.departmentId);
  if (!target) {
    return NextResponse.json({ error: "Department not found" }, { status: 404 });
  }
  if (!canAccessDepartment(ctx, target.id, allDepts)) {
    return NextResponse.json(
      { error: "You do not have permission to edit this department." },
      { status: 403 },
    );
  }

  try {
    const [updated] = await db
      .update(instituteDepartments)
      .set({
        code: parsed.data.code.trim().toUpperCase(),
        name: parsed.data.name.trim(),
      })
      .where(
        and(
          eq(instituteDepartments.id, target.id),
          eq(instituteDepartments.instituteId, ctx.institute.id),
        ),
      )
      .returning();

    await recordInstituteActivity({
      instituteId: ctx.institute.id,
      actorEmail: session.email,
      actorName: ctx.member?.fullName ?? session.name,
      actorMemberCode: ctx.member?.memberCode ?? null,
      action: "DEPARTMENT_UPDATED",
      entityType: "DEPARTMENT",
      entityLabel: `${updated.name} (${updated.code})`,
      departmentId: updated.id,
      details: "Updated department details",
    });

    return NextResponse.json({ ok: true, department: updated });
  } catch (err) {
    const causeMsg = (err as { cause?: { message?: string } })?.cause?.message;
    return NextResponse.json(
      {
        error:
          causeMsg && causeMsg.toLowerCase().includes("duplicate")
            ? "A department with that code already exists."
            : causeMsg || "Failed to update department.",
      },
      { status: 409 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to delete departments." },
      { status: 403 },
    );
  }

  if (!ctx.permissions.departments.manage) {
    return NextResponse.json(
      { error: "You do not have permission to delete departments." },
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

  const allDepts = await db
    .select()
    .from(instituteDepartments)
    .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  const target = allDepts.find((d) => d.id === departmentId);
  if (!target) {
    return NextResponse.json({ error: "Department not found" }, { status: 404 });
  }
  if (!canAccessDepartment(ctx, target.id, allDepts)) {
    return NextResponse.json(
      { error: "You do not have permission to delete this department." },
      { status: 403 },
    );
  }

  const childIds = allDepts
    .filter((d) => d.parentDepartmentId === target.id)
    .map((d) => d.id);
  const deptIdsToRemove = [target.id, ...childIds];

  const linkedCourses = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.instituteId, ctx.institute.id),
        inArray(courses.instituteDepartmentId, deptIdsToRemove),
      ),
    )
    .limit(1);

  if (linkedCourses.length > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete department while courses are assigned to it or its sub-departments. Remove or reassign those courses first.",
      },
      { status: 409 },
    );
  }

  if (childIds.length > 0) {
    await db
      .delete(instituteDepartments)
      .where(
        and(
          eq(instituteDepartments.instituteId, ctx.institute.id),
          inArray(instituteDepartments.id, childIds),
        ),
      );
  }

  await db
    .delete(instituteDepartments)
    .where(
      and(
        eq(instituteDepartments.instituteId, ctx.institute.id),
        eq(instituteDepartments.id, target.id),
      ),
    );

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "DEPARTMENT_DELETED",
    entityType: "DEPARTMENT",
    entityLabel: `${target.name} (${target.code})`,
    departmentId: null,
    details:
      childIds.length > 0
        ? `Deleted department and ${childIds.length} sub-department(s)`
        : "Deleted department",
  });

  return NextResponse.json({ ok: true });
}
