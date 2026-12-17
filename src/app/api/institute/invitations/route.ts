import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { instituteInvitations } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  normalizePermissions,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

const SectionPermSchema = z.object({
  view: z.boolean(),
  manage: z.boolean(),
});

const InviteSchema = z.object({
  invitedEmail: z.string().email(),
  designation: z.string().min(2).max(80),
  departmentId: z.number().int().positive().optional(),
  accessLevel: z.enum(["VC_REGISTRAR", "CUSTOM"]).default("CUSTOM"),
  permissions: z
    .object({
      departments: SectionPermSchema,
      courses: SectionPermSchema,
      members: SectionPermSchema,
      referredStudents: SectionPermSchema,
      rolesAccess: SectionPermSchema,
    })
    .optional(),
  scopedDepartmentIds: z.array(z.number().int().positive()).optional(),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Only validated institutes can send member invites." },
      { status: 403 },
    );
  }

  if (!ctx.permissions.members.manage) {
    return NextResponse.json(
      { error: "You do not have permission to invite institute members." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = InviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid invite details" },
      { status: 400 },
    );
  }

  const accessLevel = parsed.data.accessLevel;
  const permissions = normalizePermissions(accessLevel, parsed.data.permissions);
  const scopedDepartmentIds =
    accessLevel === "VC_REGISTRAR"
      ? []
      : parsed.data.scopedDepartmentIds &&
          parsed.data.scopedDepartmentIds.length > 0
        ? parsed.data.scopedDepartmentIds
        : parsed.data.departmentId
          ? [parsed.data.departmentId]
          : [];

  const [created] = await db
    .insert(instituteInvitations)
    .values({
      instituteId: ctx.institute.id,
      departmentId: parsed.data.departmentId ?? null,
      invitedEmail: parsed.data.invitedEmail.trim().toLowerCase(),
      designation: parsed.data.designation.trim(),
      accessLevel,
      permissions,
      scopedDepartmentIds,
      invitedByEmail: session.email,
      status: "PENDING",
    })
    .returning();

  return NextResponse.json({ ok: true, invitation: created });
}
