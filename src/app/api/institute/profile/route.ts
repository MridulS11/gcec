import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import { institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import {
  extractSectionImageUrls,
  normalizeCustomSections,
  UpdateInstituteProfileSchema,
} from "@/lib/institute-sections";
import { deleteProcessedImageSetsByUrls } from "@/lib/cloudinary";
import { formatZodError } from "@/lib/form-errors";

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

  // Only top admins or unscoped department managers may edit the institute-wide landing page.
  return withSessionRls(session, async () => {
const canEdit =
    ctx.isSuperAdmin ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    (ctx.permissions.departments.manage && ctx.scopedDepartmentIds.length === 0);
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
      formatZodError(parsed.error, "Invalid profile update."),
      { status: 400 },
    );
  }

  const oldUrls = new Set(
    [
      ctx.institute.photoUrl,
      ...extractSectionImageUrls(ctx.institute.customSections),
    ]
      .map((u) => (typeof u === "string" ? u.trim() : ""))
      .filter(Boolean),
  );

  // Re-stamp `expenseTable.updatedAt` whenever an EXPENSE_TABLE's content changes.
  const existingSections = normalizeCustomSections(ctx.institute.customSections);
  const existingExpenseById = new Map(
    existingSections
      .filter((s) => s.type === "EXPENSE_TABLE" && s.expenseTable)
      .map((s) => [s.id, s.expenseTable!]),
  );
  const nowIso = new Date().toISOString();
  const nextSections =
    parsed.data.customSections !== undefined
      ? parsed.data.customSections.map((sec) => {
          if (sec.type !== "EXPENSE_TABLE" || !sec.expenseTable) {
            return sec;
          }
          const prev = existingExpenseById.get(sec.id);
          const contentChanged =
            !prev ||
            prev.currency !== sec.expenseTable.currency ||
            (prev.note ?? "") !== (sec.expenseTable.note ?? "") ||
            JSON.stringify(prev.rows) !== JSON.stringify(sec.expenseTable.rows);
          return {
            ...sec,
            expenseTable: {
              ...sec.expenseTable,
              updatedAt:
                contentChanged || !sec.expenseTable.updatedAt
                  ? nowIso
                  : sec.expenseTable.updatedAt,
            },
          };
        })
      : undefined;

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
        nextSections !== undefined ? nextSections : ctx.institute.customSections,
    })
    .where(eq(institutes.id, ctx.institute.id))
    .returning();

  const newUrls = new Set(
    [
      updated.photoUrl,
      ...extractSectionImageUrls(updated.customSections),
    ]
      .map((u) => (typeof u === "string" ? u.trim() : ""))
      .filter(Boolean),
  );
  const removedUrls = [...oldUrls].filter((url) => !newUrls.has(url));
  if (removedUrls.length > 0) {
    const instCode = ctx.institute.instituteCode
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);
    if (instCode) {
      await deleteProcessedImageSetsByUrls(removedUrls, [
        `gcec/institute/${instCode}/`,
      ]);
    }
  }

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
  }, { instituteId: ctx.institute.id });
}
