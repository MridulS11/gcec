import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

const CustomSectionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1, "Section title is required").max(120),
  content: z.string().trim().min(1, "Section content is required").max(5000),
});

const UpdateInstituteProfileSchema = z.object({
  description: z.string().trim().max(4000).nullable().optional(),
  photoUrl: z.string().trim().max(1000).nullable().optional(),
  customSections: z.array(CustomSectionSchema).max(20).optional(),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Only validated institutes can edit their institute page." },
      { status: 403 },
    );
  }

  const canEdit =
    ctx.isSuperAdmin ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.permissions.departments.manage;
  if (!canEdit) {
    return NextResponse.json(
      { error: "You do not have permission to edit the institute page." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateInstituteProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid profile update." },
      { status: 400 },
    );
  }

  const [updated] = await db
    .update(institutes)
    .set({
      description:
        parsed.data.description !== undefined
          ? parsed.data.description || null
          : ctx.institute.description,
      photoUrl:
        parsed.data.photoUrl !== undefined
          ? parsed.data.photoUrl || null
          : ctx.institute.photoUrl,
      customSections:
        parsed.data.customSections !== undefined
          ? parsed.data.customSections
          : ctx.institute.customSections,
    })
    .where(eq(institutes.id, ctx.institute.id))
    .returning();

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail: session.email,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "INSTITUTE_PROFILE_UPDATED",
    entityType: "DEPARTMENT",
    entityLabel: `${updated.name} (${updated.instituteCode})`,
    departmentId: null,
    details: `Updated institute page description, image, or custom sections (${Array.isArray(updated.customSections) ? updated.customSections.length : 0} section(s))`,
  });

  return NextResponse.json({ ok: true, institute: updated });
}
