import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  a2aStaffInvitations,
  a2aStaffMembers,
  instituteInvitations,
  instituteJoinRequests,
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
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import {
  generateNextA2AStaffCode,
  normalizeA2APermissions,
  recordA2AActivity,
  resolveA2AContext,
} from "@/lib/a2a-rbac";
import { formatZodError } from "@/lib/form-errors";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  href: string;
  targetTab?: string;
  category:
    | "OFFER"
    | "REFERRAL"
    | "REVIEW"
    | "VERIFIED"
    | "INVITE"
    | "JOIN_REQUEST"
    | "PENDING_STUDENT"
    | "PENDING_INSTITUTE";
  inviteId?: number;
  offerId?: number;
  statusLabel?: string;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({
      userKey: "",
      invitations: [],
      offers: [],
      notifications: [],
    });
  }

  return withSessionRls(session, async () => {
const email = session.email.toLowerCase();
  const userKey = `${session.portal}:${email}`;
  const cutoff = new Date(Date.now() - SEVEN_DAYS_MS);
  const notifications: NotificationItem[] = [];

  if (session.portal === "STUDENT") {
    const [student] = await db
      .select()
      .from(studentSubmissions)
      .where(eq(studentSubmissions.email, email))
      .limit(1);

    if (!student) {
      return NextResponse.json({
        userKey,
        invitations: [],
        offers: [],
        notifications: [],
      });
    }

    const referralRows = await db
      .select({
        id: studentReferrals.id,
        instituteName: institutes.name,
        instituteCode: institutes.instituteCode,
        scholarshipTitle: studentReferrals.scholarshipTitle,
        scholarshipPercentage: studentReferrals.scholarshipPercentage,
        status: studentReferrals.status,
        referredAt: studentReferrals.referredAt,
        offeredAt: studentReferrals.offeredAt,
        acceptedAt: studentReferrals.acceptedAt,
      })
      .from(studentReferrals)
      .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
      .where(eq(studentReferrals.studentId, student.id))
      .orderBy(desc(studentReferrals.referredAt));

    const offerRows = referralRows.filter((r) => r.status === "OFFERED");

    for (const row of referralRows) {
      const eventDate =
        row.status === "ACCEPTED"
          ? row.acceptedAt ?? row.offeredAt ?? row.referredAt
          : row.status === "OFFERED"
            ? row.offeredAt ?? row.referredAt
            : row.referredAt;
      if (eventDate && eventDate >= cutoff) {
        if (row.status === "OFFERED") {
          notifications.push({
            id: `student-offer-${row.id}`,
            title: `Admission Offer: ${row.instituteName}`,
            message: row.scholarshipTitle
              ? `${row.scholarshipTitle} (${row.scholarshipPercentage}%) · Click to review`
              : "Merit Admission Offer · Click to review",
            createdAt: eventDate.toISOString(),
            href: "/student?tab=REFERRALS",
            targetTab: "REFERRALS",
            category: "OFFER",
            offerId: row.id,
            statusLabel: "Offered",
          });
        } else if (row.status === "ACCEPTED") {
          notifications.push({
            id: `student-accepted-${row.id}`,
            title: `Offer Accepted: ${row.instituteName}`,
            message: `You accepted the admission offer from ${row.instituteCode}.`,
            createdAt: eventDate.toISOString(),
            href: "/student?tab=REFERRALS",
            targetTab: "REFERRALS",
            category: "REFERRAL",
            statusLabel: "Accepted",
          });
        } else if (row.status === "DECLINED") {
          notifications.push({
            id: `student-declined-${row.id}`,
            title: `Offer Rejected: ${row.instituteName}`,
            message: `Admission offer from ${row.instituteCode} was rejected.`,
            createdAt: eventDate.toISOString(),
            href: "/student?tab=REFERRALS",
            targetTab: "REFERRALS",
            category: "REFERRAL",
            statusLabel: "Rejected",
          });
        } else {
          notifications.push({
            id: `student-referral-${row.id}`,
            title: `Referred to ${row.instituteName}`,
            message: row.scholarshipTitle
              ? `With ${row.scholarshipTitle} (${row.scholarshipPercentage}%) scholarship consideration.`
              : `Your verified profile has been referred to ${row.instituteCode}.`,
            createdAt: eventDate.toISOString(),
            href: "/student?tab=REFERRALS",
            targetTab: "REFERRALS",
            category: "REFERRAL",
            statusLabel: "Referred",
          });
        }
      }
    }

    if (
      student.reviewRequired &&
      student.reviewMarkedAt &&
      student.reviewMarkedAt >= cutoff
    ) {
      notifications.push({
        id: `student-review-${student.id}-${student.reviewMarkedAt.getTime()}`,
        title: "Application Marked for Review",
        message:
          student.reviewComment?.trim() ||
          "A2A requested updates to your application. Click to re-submit.",
        createdAt: student.reviewMarkedAt.toISOString(),
        href: "/student",
        category: "REVIEW",
        statusLabel: "Action Required",
      });
    }

    if (
      student.isValidated &&
      student.validatedAt &&
      student.validatedAt >= cutoff
    ) {
      notifications.push({
        id: `student-verified-${student.id}`,
        title: "Profile Verified by A2A",
        message: "You can now explore validated institutes, courses, and scholarships.",
        createdAt: student.validatedAt.toISOString(),
        href: "/student?tab=EXPLORE",
        targetTab: "EXPLORE",
        category: "VERIFIED",
        statusLabel: "Verified",
      });
    }

    notifications.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return NextResponse.json({
      userKey,
      invitations: [],
      offers: offerRows.map((o) => ({
        id: o.id,
        instituteName: o.instituteName,
        instituteCode: o.instituteCode,
        scholarshipTitle: o.scholarshipTitle,
        scholarshipPercentage: o.scholarshipPercentage,
        offeredAt: o.offeredAt,
      })),
      notifications,
    });
  }

  if (session.portal === "A2A") {
    const a2aRows = await db
      .select()
      .from(a2aStaffInvitations)
      .where(
        and(
          eq(a2aStaffInvitations.invitedEmail, email),
          gte(a2aStaffInvitations.createdAt, cutoff),
        ),
      )
      .orderBy(desc(a2aStaffInvitations.createdAt));

    const pendingA2AInvites = a2aRows.filter((r) => r.status === "PENDING");
    for (const r of a2aRows) {
      notifications.push({
        id: `a2a-invite-${r.id}-${r.status}`,
        title:
          r.status === "PENDING"
            ? "A2A Staff Invitation Received"
            : `A2A Invitation ${r.status.charAt(0) + r.status.slice(1).toLowerCase()}`,
        message: `${r.designation} · Centralized A2A Headquarters`,
        createdAt: (r.respondedAt ?? r.createdAt).toISOString(),
        href: "/a2a",
        category: "INVITE",
        inviteId: r.status === "PENDING" ? r.id : undefined,
        statusLabel: r.status,
      });
    }

    const ctx = await resolveA2AContext(email);
    if (ctx.isAuthorized) {
      if (ctx.isSuperAdmin || ctx.permissions.students.view) {
        const recentStudents = await db
          .select({
            id: studentSubmissions.id,
            fullName: studentSubmissions.fullName,
            applicantId: studentSubmissions.applicantId,
            createdAt: studentSubmissions.createdAt,
          })
          .from(studentSubmissions)
          .where(
            and(
              eq(studentSubmissions.isValidated, false),
              gte(studentSubmissions.createdAt, cutoff),
            ),
          )
          .orderBy(desc(studentSubmissions.createdAt))
          .limit(15);

        for (const s of recentStudents) {
          notifications.push({
            id: `a2a-pending-student-${s.id}`,
            title: `New Student Application: ${s.fullName}`,
            message: `ID ${s.applicantId} · Awaiting verification`,
            createdAt: s.createdAt.toISOString(),
            href: "/a2a/students",
            targetTab: "STUDENTS",
            category: "PENDING_STUDENT",
            statusLabel: "Pending",
          });
        }
      }

      if (ctx.isSuperAdmin || ctx.permissions.institutes.view) {
        const recentInsts = await db
          .select({
            id: institutes.id,
            name: institutes.name,
            instituteCode: institutes.instituteCode,
            createdAt: institutes.createdAt,
          })
          .from(institutes)
          .where(
            and(
              ne(institutes.validationStatus, "VALIDATED"),
              gte(institutes.createdAt, cutoff),
            ),
          )
          .orderBy(desc(institutes.createdAt))
          .limit(15);

        for (const inst of recentInsts) {
          notifications.push({
            id: `a2a-pending-inst-${inst.id}`,
            title: `Institute Pending Validation: ${inst.name}`,
            message: `Code ${inst.instituteCode} · Click to review`,
            createdAt: inst.createdAt.toISOString(),
            href: "/a2a/institutes",
            targetTab: "INSTITUTES",
            category: "PENDING_INSTITUTE",
            statusLabel: "Pending",
          });
        }
      }
    }

    notifications.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return NextResponse.json({
      userKey,
      invitations: pendingA2AInvites.map((r) => ({
        id: r.id,
        designation: r.designation,
        accessLevel: r.accessLevel,
        instituteName: "GCEC · A2A Super-Admin Portal",
        instituteCode: "A2A-HQ",
        location: "Centralized A2A Headquarters",
      })),
      offers: [],
      notifications,
    });
  }

  // INSTITUTE portal
  const rows = await db
    .select({
      id: instituteInvitations.id,
      designation: instituteInvitations.designation,
      accessLevel: instituteInvitations.accessLevel,
      status: instituteInvitations.status,
      createdAt: instituteInvitations.createdAt,
      respondedAt: instituteInvitations.respondedAt,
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
        eq(instituteInvitations.invitedEmail, email),
        gte(instituteInvitations.createdAt, cutoff),
      ),
    )
    .orderBy(desc(instituteInvitations.createdAt));

  const pendingInstInvites = rows.filter((r) => r.status === "PENDING");
  for (const r of rows) {
    notifications.push({
      id: `inst-invite-${r.id}-${r.status}`,
      title:
        r.status === "PENDING"
          ? `Invite: ${r.instituteName}`
          : `Invite ${r.status.charAt(0) + r.status.slice(1).toLowerCase()}: ${r.instituteName}`,
      message: `${r.designation} · ${r.status === "PENDING" ? "Click to respond" : r.instituteCode}`,
      createdAt: (r.respondedAt ?? r.createdAt).toISOString(),
      href: "/institute",
      category: "INVITE",
      inviteId: r.status === "PENDING" ? r.id : undefined,
      statusLabel: r.status,
    });
  }

  const instCtx = await resolveInstituteContext(email);
  if (
    instCtx &&
    instCtx.institute.reviewRequired &&
    instCtx.institute.reviewMarkedAt &&
    instCtx.institute.reviewMarkedAt >= cutoff
  ) {
    notifications.push({
      id: `inst-review-${instCtx.institute.id}-${instCtx.institute.reviewMarkedAt.getTime()}`,
      title: "Institute Application Marked for Review",
      message:
        instCtx.institute.reviewComment?.trim() ||
        "A2A requested updates to your institute application. Click to re-submit.",
      createdAt: instCtx.institute.reviewMarkedAt.toISOString(),
      href: "/institute",
      category: "REVIEW",
      statusLabel: "Action Required",
    });
  }

  if (instCtx && instCtx.institute.validationStatus === "VALIDATED") {
    if (instCtx.permissions.members.view) {
      const recentJoins = await db
        .select({
          id: instituteJoinRequests.id,
          applicantName: instituteJoinRequests.applicantName,
          applicantEmail: instituteJoinRequests.applicantEmail,
          status: instituteJoinRequests.status,
          createdAt: instituteJoinRequests.createdAt,
        })
        .from(instituteJoinRequests)
        .where(
          and(
            eq(instituteJoinRequests.instituteId, instCtx.institute.id),
            gte(instituteJoinRequests.createdAt, cutoff),
          ),
        )
        .orderBy(desc(instituteJoinRequests.createdAt))
        .limit(15);

      for (const jr of recentJoins) {
        notifications.push({
          id: `inst-join-${jr.id}-${jr.status}`,
          title: `Staff Join Request: ${jr.applicantName || jr.applicantEmail}`,
          message: `${jr.applicantEmail} · Status: ${jr.status}`,
          createdAt: jr.createdAt.toISOString(),
          href: "/institute?tab=MEMBERS",
          targetTab: "MEMBERS",
          category: "JOIN_REQUEST",
          statusLabel: jr.status,
        });
      }
    }

    if (instCtx.permissions.referredStudents.view) {
      const recentRefs = await db
        .select({
          id: studentReferrals.id,
          studentName: studentSubmissions.fullName,
          applicantId: studentSubmissions.applicantId,
          scholarshipTitle: studentReferrals.scholarshipTitle,
          scholarshipPercentage: studentReferrals.scholarshipPercentage,
          status: studentReferrals.status,
          referredAt: studentReferrals.referredAt,
        })
        .from(studentReferrals)
        .innerJoin(
          studentSubmissions,
          eq(studentReferrals.studentId, studentSubmissions.id),
        )
        .where(
          and(
            eq(studentReferrals.instituteId, instCtx.institute.id),
            gte(studentReferrals.referredAt, cutoff),
          ),
        )
        .orderBy(desc(studentReferrals.referredAt))
        .limit(15);

      for (const ref of recentRefs) {
        notifications.push({
          id: `inst-ref-${ref.id}-${ref.status}`,
          title: `Referred Student: ${ref.studentName}`,
          message: ref.scholarshipTitle
            ? `${ref.applicantId} · ${ref.scholarshipTitle} (${ref.scholarshipPercentage}%)`
            : `${ref.applicantId} · Status: ${ref.status}`,
          createdAt: ref.referredAt.toISOString(),
          href: "/institute?tab=REFERRED_STUDENTS",
          targetTab: "REFERRED_STUDENTS",
          category: "REFERRAL",
          statusLabel: ref.status,
        });
      }
    }
  }

  notifications.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return NextResponse.json({
    userKey,
    invitations: pendingInstInvites.map((r) => ({
      id: r.id,
      designation: r.designation,
      accessLevel: r.accessLevel,
      instituteName: r.instituteName,
      instituteCode: r.instituteCode,
      location:
        r.address || `${r.cityCode}, ${r.stateCode}, ${r.countryCode}`,
    })),
    offers: [],
    notifications,
  });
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

  return withSessionRls(session, async () => {
const body = await req.json().catch(() => null);
  const parsed = RespondSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid request"),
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
  });
}
