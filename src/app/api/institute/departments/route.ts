import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { instituteDepartments } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  canAccessDepartment,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

const DeptSchema = z.object({
  code: z.string().min(2).max(16),
  name: z.string().min(2).max(120),
  parentDepartmentId: z.number().int().positive().nullable().optional(),
});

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
  const parsed = DeptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid department details" },
      { status: 400 },
    );
  }

  const parentId = parsed.data.parentDepartmentId ?? null;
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

  const [created] = await db
    .insert(instituteDepartments)
    .values({
      instituteId: ctx.institute.id,
      parentDepartmentId: parentId,
      code: parsed.data.code.trim().toUpperCase(),
      name: parsed.data.name.trim(),
    })
    .returning();

  return NextResponse.json({ ok: true, department: created });
}
