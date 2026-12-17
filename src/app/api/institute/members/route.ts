import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { instituteInvitations, instituteMembers } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  recordInstituteActivity,
  resolveInstituteContext,
} from "@/lib/institute-rbac";

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Institute must be validated to remove members." },
      { status: 403 },
    );
  }

  const authorized =
    ctx.isSuperAdmin ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.permissions.members.manage ||
    ctx.permissions.rolesAccess.manage;

  if (!authorized) {
    return NextResponse.json(
      { error: "You do not have permission to remove institute members." },
      { status: 403 },
    );
  }

  const queryMemberId = Number(req.nextUrl.searchParams.get("memberId"));
  let memberId =
    Number.isInteger(queryMemberId) && queryMemberId > 0 ? queryMemberId : 0;

  if (!memberId) {
    const body = await req.json().catch(() => null);
    if (body && typeof body.memberId === "number" && body.memberId > 0) {
      memberId = body.memberId;
    }
  }

  if (!memberId) {
    return NextResponse.json(
      { error: "Valid memberId is required." },
      { status: 400 },
    );
  }

  const [target] = await db
    .select()
    .from(instituteMembers)
    .where(
      and(
        eq(instituteMembers.id, memberId),
        eq(instituteMembers.instituteId, ctx.institute.id),
      ),
    )
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }

  if (target.isCreator) {
    return NextResponse.json(
      { error: "The institute creator (Super-Admin) cannot be removed." },
      { status: 403 },
    );
  }

  const actorEmail = session.email.trim().toLowerCase();
  const targetEmail = target.email.trim().toLowerCase();

  if (targetEmail === actorEmail) {
    return NextResponse.json(
      { error: "You cannot remove yourself from the institute." },
      { status: 400 },
    );
  }

  await db
    .delete(instituteMembers)
    .where(
      and(
        eq(instituteMembers.id, target.id),
        eq(instituteMembers.instituteId, ctx.institute.id),
      ),
    );

  // Mark ACCEPTED/PENDING invitations for this email as REMOVED so sync won't re-add them
  await db
    .update(instituteInvitations)
    .set({ status: "REMOVED" })
    .where(
      and(
        eq(instituteInvitations.instituteId, ctx.institute.id),
        eq(instituteInvitations.invitedEmail, targetEmail),
        inArray(instituteInvitations.status, ["ACCEPTED", "PENDING"]),
      ),
    );

  const scopedIds = Array.isArray(target.scopedDepartmentIds)
    ? (target.scopedDepartmentIds as unknown[]).filter(
        (id): id is number => typeof id === "number",
      )
    : [];

  await recordInstituteActivity({
    instituteId: ctx.institute.id,
    actorEmail,
    actorName: ctx.member?.fullName ?? session.name,
    actorMemberCode: ctx.member?.memberCode ?? null,
    action: "MEMBER_REMOVED",
    entityType: "MEMBER",
    entityLabel: `${target.fullName || target.email}${target.memberCode ? ` (${target.memberCode})` : ""}`,
    departmentId: scopedIds[0] ?? null,
    details: `Removed ${target.email} (${target.designation}) from institute`,
  });

  return NextResponse.json({ ok: true });
}
