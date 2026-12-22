import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  a2aStaffInvitations,
  a2aStaffMembers,
  instituteInvitations,
  instituteMembers,
  institutes,
  studentReferrals,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  generateNextMemberCode,
  normalizePermissions,
  recordInstituteActivity,
} from "@/lib/institute-rbac";
import {
  generateNextA2AStaffCode,
  normalizeA2APermissions,
  recordA2AActivity,
} from "@/lib/a2a-rbac";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ invitations: [], offers: [] });
  }

  if (session.portal === "STUDENT") {
    const [student] = await db
      .select({ id: studentSubmissions.id })
      .from(studentSubmissions)
      .where(eq(studentSubmissions.email, session.email.toLowerCase()))
      .limit(1);

    if (!student) {
      return NextResponse.json({ invitations: [], offers: [] });
    }

    const offerRows = await db
      .select({
        id: studentReferrals.id,
        instituteName: institutes.name,
        instituteCode: institutes.instituteCode,
        scholarshipTitle: studentReferrals.scholarshipTitle,
        scholarshipPercentage: studentReferrals.scholarshipPercentage,
        offeredAt: studentReferrals.offeredAt,
      })
      .from(studentReferrals)
      .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
      .where(
        and(
          eq(studentReferrals.studentId, student.id),
          eq(studentReferrals.status, "OFFERED"),
        ),
      )
      .orderBy(desc(studentReferrals.offeredAt));

    return NextResponse.json({ invitations: [], offers: offerRows });
  }

  if (session.portal === "A2A") {
    const a2aRows = await db
      .select()
      .from(a2aStaffInvitations)
      .where(
        and(
          eq(a2aStaffInvitations.invitedEmail, session.email.toLowerCase()),
          eq(a2aStaffInvitations.status, "PENDING"),
        ),
      )
      .orderBy(desc(a2aStaffInvitations.createdAt));

    return NextResponse.json({
      invitations: a2aRows.map((r) => ({
        id: r.id,
        designation: r.designation,
        accessLevel: r.accessLevel,
        instituteName: "GCEC · A2A Super-Admin Portal",
        instituteCode: "A2A-HQ",
        location: "Centralized A2A Headquarters",
      })),
    });
  }

  const rows = await db
    .select({
      id: instituteInvitations.id,
      designation: instituteInvitations.designation,
      accessLevel: instituteInvitations.accessLevel,
      status: instituteInvitations.status,
      createdAt: instituteInvitations.createdAt,
      instituteName: institutes.name,
      instituteCode: institutes.instituteCode,
      address: institutes.address,
      cityCode: institutes.cityCode,
      stateCode: institutes.stateCode,
      countryCode: institutes.countryCode,
    })
    .from(instituteInvitations)
    .innerJoin(institutes, eq(instituteInvitations.instituteId, institutes.id))
    .where(
      and(
        eq(instituteInvitations.invitedEmail, session.email.toLowerCase()),
        eq(instituteInvitations.status, "PENDING"),
      ),
    )
    .orderBy(desc(instituteInvitations.createdAt));

  return NextResponse.json({
    invitations: rows.map((r) => ({
      id: r.id,
      designation: r.designation,
      accessLevel: r.accessLevel,
      instituteName: r.instituteName,
      instituteCode: r.instituteCode,
      location:
        r.address || `${r.cityCode}, ${r.stateCode}, ${r.countryCode}`,
    })),
  });
}

const RespondSchema = z.discriminatedUnion("action", [
  z.object({
    invitationId: z.number().int().positive(),
    action: z.literal("REJECT"),
  }),
  z.object({
    invitationId: z.number().int().positive(),
    action: z.literal("ACCEPT"),
    fullName: z.string().trim().min(2).max(120).optional(),
    address: z.string().trim().min(4, "Address is required").max(300),
    phone: z.string().trim().min(6, "Contact number is required").max(40),
    photoUrl: z.string().trim().min(1).optional(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = RespondSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request" },
      { status: 400 },
    );
  }

  const email = session.email.trim().toLowerCase();
  const nextStatus = parsed.data.action === "ACCEPT" ? "ACCEPTED" : "REJECTED";

  if (session.portal === "A2A") {
    const [updatedA2A] = await db
      .update(a2aStaffInvitations)
      .set({
        status: nextStatus,
        respondedAt: new Date(),
      })
      .where(
        and(
          eq(a2aStaffInvitations.id, parsed.data.invitationId),
          eq(a2aStaffInvitations.invitedEmail, email),
          eq(a2aStaffInvitations.status, "PENDING"),
        ),
      )
      .returning();

    if (!updatedA2A) {
      return NextResponse.json(
        { error: "Invitation not found or already responded." },
        { status: 404 },
      );
    }

    if (parsed.data.action === "ACCEPT") {
      const { address, phone } = parsed.data;
      const fullName = parsed.data.fullName?.trim() || session.name || email;
      const level =
        updatedA2A.accessLevel === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM";
      const perms = normalizeA2APermissions(level, updatedA2A.permissions);
      const scoped =
        level === "SUPER_ADMIN"
          ? []
          : Array.isArray(updatedA2A.scopedDepartmentIds)
            ? (updatedA2A.scopedDepartmentIds as unknown[]).filter(
                (id): id is number => typeof id === "number",
              )
            : [];

      const [existingStaff] = await db
        .select({ staffCode: a2aStaffMembers.staffCode })
        .from(a2aStaffMembers)
        .where(eq(a2aStaffMembers.email, email))
        .limit(1);

      const staffCode =
        existingStaff?.staffCode ?? (await generateNextA2AStaffCode());

      await db
        .insert(a2aStaffMembers)
        .values({
          staffCode,
          roleId: updatedA2A.roleId ?? null,
          roleName: updatedA2A.roleName ?? null,
          hasCustomAccess: updatedA2A.hasCustomAccess ?? false,
          email,
          fullName,
          phone,
          address,
          designation: updatedA2A.designation,
          accessLevel: level,
          permissions: perms,
          scopedDepartmentIds: scoped,
          isSuperAdmin: level === "SUPER_ADMIN",
        })
        .onConflictDoUpdate({
          target: [a2aStaffMembers.email],
          set: {
            staffCode,
            roleId: updatedA2A.roleId ?? null,
            roleName: updatedA2A.roleName ?? null,
            hasCustomAccess: updatedA2A.hasCustomAccess ?? false,
            fullName,
            phone,
            address,
            designation: updatedA2A.designation,
            accessLevel: level,
            permissions: perms,
            scopedDepartmentIds: scoped,
            isSuperAdmin: level === "SUPER_ADMIN",
            updatedAt: new Date(),
          },
        });

      await recordA2AActivity({
        actorEmail: email,
        actorName: fullName,
        actorStaffCode: staffCode,
        action: "A2A_INVITE_ACCEPTED",
        entityType: "STAFF",
        entityLabel: `${fullName} (${staffCode})`,
        departmentId: scoped[0] ?? null,
        details: `Joined A2A as ${updatedA2A.designation}${updatedA2A.roleName ? ` · Role: ${updatedA2A.roleName}${updatedA2A.hasCustomAccess ? " (custom)" : ""}` : ""}`,
      });
    } else {
      await recordA2AActivity({
        actorEmail: email,
        actorName: session.name,
        actorStaffCode: null,
        action: "A2A_INVITE_REJECTED",
        entityType: "INVITATION",
        entityLabel: `${email} (${updatedA2A.designation})`,
        departmentId: null,
        details: "A2A staff invitation rejected by recipient",
      });
    }

    return NextResponse.json({ ok: true, status: nextStatus });
  }

  const [updated] = await db
    .update(instituteInvitations)
    .set({
      status: nextStatus,
      respondedAt: new Date(),
    })
    .where(
      and(
        eq(instituteInvitations.id, parsed.data.invitationId),
        eq(instituteInvitations.invitedEmail, email),
        eq(instituteInvitations.status, "PENDING"),
      ),
    )
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Invitation not found or already responded." },
      { status: 404 },
    );
  }

  if (parsed.data.action === "ACCEPT") {
    const { address, phone, photoUrl } = parsed.data;
    const fullName = parsed.data.fullName?.trim() || session.name || email;
    if (!photoUrl) {
      return NextResponse.json(
        { error: "Please upload your profile photo before joining." },
        { status: 400 },
      );
    }
    const level =
      updated.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM";
    const perms = normalizePermissions(level, updated.permissions);
    const scoped =
      level === "VC_REGISTRAR"
        ? []
        : Array.isArray(updated.scopedDepartmentIds)
          ? (updated.scopedDepartmentIds as unknown[]).filter(
              (id): id is number => typeof id === "number",
            )
          : updated.departmentId
            ? [updated.departmentId]
            : [];

    const [inst] = await db
      .select({ shortTag: institutes.shortTag })
      .from(institutes)
      .where(eq(institutes.id, updated.instituteId))
      .limit(1);

    const [existingMember] = await db
      .select({ memberCode: instituteMembers.memberCode })
      .from(instituteMembers)
      .where(
        and(
          eq(instituteMembers.instituteId, updated.instituteId),
          eq(instituteMembers.email, email),
        ),
      )
      .limit(1);

    const memberCode =
      existingMember?.memberCode ??
      (await generateNextMemberCode(
        updated.instituteId,
        inst?.shortTag || "INST",
      ));

    await db
      .insert(instituteMembers)
      .values({
        instituteId: updated.instituteId,
        memberCode,
        roleId: updated.roleId ?? null,
        roleName: updated.roleName ?? null,
        hasCustomAccess: updated.hasCustomAccess ?? false,
        email,
        fullName,
        phone,
        address,
        photoUrl,
        designation: updated.designation,
        accessLevel: level,
        permissions: perms,
        scopedDepartmentIds: scoped,
        isCreator: false,
      })
      .onConflictDoUpdate({
        target: [instituteMembers.instituteId, instituteMembers.email],
        set: {
          memberCode,
          roleId: updated.roleId ?? null,
          roleName: updated.roleName ?? null,
          hasCustomAccess: updated.hasCustomAccess ?? false,
          fullName,
          phone,
          address,
          photoUrl,
          designation: updated.designation,
          accessLevel: level,
          permissions: perms,
          scopedDepartmentIds: scoped,
          updatedAt: new Date(),
        },
      });

    await recordInstituteActivity({
      instituteId: updated.instituteId,
      actorEmail: email,
      actorName: fullName,
      actorMemberCode: memberCode,
      action: "INVITE_ACCEPTED",
      entityType: "MEMBER",
      entityLabel: `${fullName} (${memberCode})`,
      departmentId: scoped[0] ?? updated.departmentId ?? null,
      details: `Joined as ${updated.designation}${updated.roleName ? ` · Role: ${updated.roleName}${updated.hasCustomAccess ? " (custom)" : ""}` : ""}`,
    });
  } else {
    await recordInstituteActivity({
      instituteId: updated.instituteId,
      actorEmail: email,
      actorName: session.name,
      actorMemberCode: null,
      action: "INVITE_REJECTED",
      entityType: "INVITATION",
      entityLabel: `${email} (${updated.designation})`,
      departmentId: updated.departmentId ?? null,
      details: "Invitation rejected by recipient",
    });
  }

  return NextResponse.json({ ok: true, status: nextStatus });
}
