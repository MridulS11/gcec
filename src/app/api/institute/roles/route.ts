import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { instituteInvitations, instituteMembers } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  normalizePermissions,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

const SectionPermSchema = z.object({
  view: z.boolean(),
  manage: z.boolean(),
});

const PermissionsSchema = z.object({
  departments: SectionPermSchema,
  courses: SectionPermSchema,
  members: SectionPermSchema,
  referredStudents: SectionPermSchema,
  rolesAccess: SectionPermSchema,
});

const UpdateRoleSchema = z.union([
  z.object({
    memberId: z.number().int().positive(),
    accessLevel: z.enum(["SUPER_ADMIN", "VC_REGISTRAR", "CUSTOM"]),
    designation: z.string().min(2).max(80).optional(),
    permissions: PermissionsSchema,
    scopedDepartmentIds: z.array(z.number().int().positive()),
  }),
  z.object({
    invitationId: z.number().int().positive(),
    accessLevel: z.enum(["VC_REGISTRAR", "CUSTOM"]),
    designation: z.string().min(2).max(80).optional(),
    permissions: PermissionsSchema,
    scopedDepartmentIds: z.array(z.number().int().positive()),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to manage roles." },
      { status: 403 },
    );
  }

  if (
    !ctx.isSuperAdmin &&
    ctx.accessLevel !== "VC_REGISTRAR" &&
    !ctx.permissions.rolesAccess.manage
  ) {
    return NextResponse.json(
      { error: "You do not have permission to update Roles & Access." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message || "Invalid role update payload",
      },
      { status: 400 },
    );
  }

  if ("invitationId" in parsed.data) {
    const [targetInv] = await db
      .select()
      .from(instituteInvitations)
      .where(
        and(
          eq(instituteInvitations.id, parsed.data.invitationId),
          eq(instituteInvitations.instituteId, ctx.institute.id),
        ),
      )
      .limit(1);

    if (!targetInv) {
      return NextResponse.json(
        { error: "Invitation not found" },
        { status: 404 },
      );
    }

    const normalizedPerms = normalizePermissions(
      parsed.data.accessLevel,
      parsed.data.permissions,
    );
    const scopedIds =
      parsed.data.accessLevel === "VC_REGISTRAR"
        ? []
        : parsed.data.scopedDepartmentIds;

    const [updatedInv] = await db
      .update(instituteInvitations)
      .set({
        accessLevel: parsed.data.accessLevel,
        designation:
          parsed.data.designation?.trim() || targetInv.designation,
        permissions: normalizedPerms,
        scopedDepartmentIds: scopedIds,
      })
      .where(eq(instituteInvitations.id, targetInv.id))
      .returning();

    return NextResponse.json({ ok: true, invitation: updatedInv });
  }

  const [target] = await db
    .select()
    .from(instituteMembers)
    .where(
      and(
        eq(instituteMembers.id, parsed.data.memberId),
        eq(instituteMembers.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const normalizedPerms = normalizePermissions(
    parsed.data.accessLevel,
    parsed.data.permissions,
  );
  const scopedIds =
    parsed.data.accessLevel === "SUPER_ADMIN" ||
    parsed.data.accessLevel === "VC_REGISTRAR"
      ? []
      : parsed.data.scopedDepartmentIds;

  const [updated] = await db
    .update(instituteMembers)
    .set({
      accessLevel: parsed.data.accessLevel,
      designation: parsed.data.designation?.trim() || target.designation,
      permissions: normalizedPerms,
      scopedDepartmentIds: scopedIds,
      updatedAt: new Date(),
    })
    .where(eq(instituteMembers.id, target.id))
    .returning();

  return NextResponse.json({ ok: true, member: updated });
}
