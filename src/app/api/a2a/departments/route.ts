import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { a2aDepartments } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";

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
}
