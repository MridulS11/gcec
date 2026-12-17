import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { masterCourses } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { ensureMasterCourses } from "@/lib/master-courses";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";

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

export async function GET() {
  const list = await ensureMasterCourses();
  return NextResponse.json({ masterCourses: list });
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
