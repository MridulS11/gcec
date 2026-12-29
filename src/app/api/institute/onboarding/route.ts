import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { and } from "drizzle-orm";
import { z } from "zod";
import { db, isUniqueViolation } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  deleteProcessedImageSetsByUrls,
  extractGcecCloudinaryImagePublicId,
  sanitizeFolderId,
} from "@/lib/cloudinary";
import {
  courses,
  courseSubjects,
  instituteActivities,
  instituteDepartments,
  instituteInvitations,
  instituteJoinRequests,
  instituteMembers,
  instituteRoles,
  institutes,
  scholarships,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  formatInstituteId,
  formatMemberId,
  generateInstituteShortTag,
  generateTwoLetterCode,
} from "@/lib/id-generator";
import { ensureMasterCourses } from "@/lib/master-courses";
import {
  FULL_PERMISSIONS,
  canAccessDepartment,
  canViewActivity,
  extractDepartmentIds,
  generateNextMemberCode,
  isDepartmentScoped,
  isInstituteTopAdmin,
  normalizePermissions,
  overlapsAccessibleDepartments,
  resolveInstituteContext,
} from "@/lib/institute-rbac";
import { sanitizeActivityForViewer } from "@/lib/activity-redaction";
import {
  checkWriteBurstGuard,
  claimIdempotencyKey,
} from "@/lib/request-guards";
import { formatZodError } from "@/lib/form-errors";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function isTrustedCloudinaryImageUrl(
  val: string,
  scope: "institute" | "staff",
): boolean {
  try {
    const parsed = new URL(val);
    const re =
      scope === "institute"
        ? /\/image\/(upload|authenticated)\/.*\/gcec\/institute\//i
        : /\/image\/(upload|authenticated)\/.*\/gcec\/staff\//i;
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "res.cloudinary.com" &&
      re.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

function matchesAnyPrefix(publicId: string | null, prefixes: string[]): boolean {
  if (!publicId) return false;
  const lower = publicId.toLowerCase();
  return prefixes.some((p) => lower.startsWith(p.toLowerCase()));
}

const OnboardingSchema = z.object({
  name: z.string().min(2),
  country: z.string().min(2, "Country is required"),
  state: z.string().min(2, "State is required"),
  city: z.string().min(2, "City is required"),
  pincode: z.string().min(3, "Pincode / Postal code is required"),
  website: z.string().optional(),
  registrarPhone: z.string().min(6, "Registrar office contact number is required"),
  address: z.string().min(4),
  institutePhotoUrl: z
    .string()
    .min(1, "Institute photo is required")
    .refine(
      (val) => isTrustedCloudinaryImageUrl(val, "institute"),
      "Institute photo URL must be a trusted uploaded institute asset.",
    ),
  staffPhotoUrl: z
    .string()
    .min(1, "Onboarding staff photo is required")
    .refine(
      (val) => isTrustedCloudinaryImageUrl(val, "staff"),
      "Onboarding staff photo URL must be a trusted uploaded staff asset.",
    ),
  documents: z
    .array(
      z.object({
        name: z.string().min(1),
        sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
        mimeType: z.string().min(1),
        url: z
          .string()
          .min(1)
          .refine((val) => {
            try {
              const parsed = new URL(val);
              return (
                parsed.protocol === "https:" &&
                parsed.hostname === "res.cloudinary.com" &&
                /\/(image|raw)\/upload\/.*\/gcec\/institute\//i.test(
                  parsed.pathname,
                )
              );
            } catch {
              return false;
            }
          }, "Document URL must be a trusted uploaded institute asset."),
      }),
    )
    .min(1, "At least one verification document is required"),
});

async function resolveUniqueShortTag(
  name: string,
  academicYear: number,
): Promise<string> {
  const base = generateInstituteShortTag(name);
  const existing = await db
    .select({ shortTag: institutes.shortTag })
    .from(institutes)
    .where(eq(institutes.academicYear, academicYear));
  const used = new Set(existing.map((r) => r.shortTag.toUpperCase()));

  if (!used.has(base)) return base;

  const prefix = base.slice(0, 3);
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789") {
    const candidate = `${prefix}${ch}`.slice(0, 4);
    if (!used.has(candidate)) return candidate;
  }
  return base;
}

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveInstituteContext(session.email);
  if (!ctx) {
    const email = session.email.trim().toLowerCase();
    const myJoinRequests = await db
      .select({
        id: instituteJoinRequests.id,
        instituteId: instituteJoinRequests.instituteId,
        instituteName: institutes.name,
        instituteCode: institutes.instituteCode,
        applicantEmail: instituteJoinRequests.applicantEmail,
        applicantName: instituteJoinRequests.applicantName,
        status: instituteJoinRequests.status,
        assignedDepartmentId: instituteJoinRequests.assignedDepartmentId,
        assignedDepartmentName: instituteDepartments.name,
        assignedRoleId: instituteJoinRequests.assignedRoleId,
        assignedRoleName: instituteJoinRequests.assignedRoleName,
        respondedAt: instituteJoinRequests.respondedAt,
        createdAt: instituteJoinRequests.createdAt,
      })
      .from(instituteJoinRequests)
      .innerJoin(
        institutes,
        eq(instituteJoinRequests.instituteId, institutes.id),
      )
      .leftJoin(
        instituteDepartments,
        eq(instituteJoinRequests.assignedDepartmentId, instituteDepartments.id),
      )
      .where(eq(instituteJoinRequests.applicantEmail, email))
      .orderBy(desc(instituteJoinRequests.createdAt), desc(instituteJoinRequests.id));

    return NextResponse.json({
      institute: null,
      departments: [],
      courses: [],
      courseSubjects: [],
      invitations: [],
      joinRequests: [],
      myJoinRequests,
      members: [],
      roles: [],
      activities: [],
      rbac: null,
    });
  }

  return withSessionRls(session, async () => {
    const allDepts = await db
      .select()
      .from(instituteDepartments)
      .where(eq(instituteDepartments.instituteId, ctx.institute.id));

  const visibleDepts = ctx.permissions.departments.view
    ? allDepts.filter((d) => canAccessDepartment(ctx, d.id, allDepts))
    : [];

  const allCourses = ctx.permissions.courses.view
    ? await db
        .select()
        .from(courses)
        .where(eq(courses.instituteId, ctx.institute.id))
    : [];

  const visibleCourses = allCourses.filter((c) =>
    canAccessDepartment(ctx, c.instituteDepartmentId, allDepts),
  );

  const visibleCourseIds = new Set(visibleCourses.map((c) => c.id));
  const allSubjects = ctx.permissions.courses.view
    ? await db
        .select()
        .from(courseSubjects)
        .where(eq(courseSubjects.instituteId, ctx.institute.id))
        .orderBy(
          asc(courseSubjects.yearNumber),
          asc(courseSubjects.termNumber),
          asc(courseSubjects.createdAt),
        )
    : [];

  const visibleSubjects = allSubjects.filter((s) =>
    visibleCourseIds.has(s.courseId),
  );

  const invites =
    ctx.permissions.members.view || ctx.permissions.rolesAccess.view
      ? await db
          .select()
          .from(instituteInvitations)
          .where(eq(instituteInvitations.instituteId, ctx.institute.id))
          .orderBy(desc(instituteInvitations.createdAt))
      : [];

  let members =
    ctx.permissions.rolesAccess.view || ctx.permissions.members.view
      ? await db
          .select()
          .from(instituteMembers)
          .where(eq(instituteMembers.instituteId, ctx.institute.id))
          .orderBy(desc(instituteMembers.isCreator), instituteMembers.createdAt)
      : [];

  // Ensure every ACCEPTED invitation for this institute is reflected in institute_members
  if (ctx.permissions.rolesAccess.view || ctx.permissions.members.view) {
    const memberEmails = new Set(members.map((m) => m.email.toLowerCase()));
    const missingAccepted = invites.filter(
      (inv) =>
        inv.status === "ACCEPTED" &&
        !memberEmails.has(inv.invitedEmail.trim().toLowerCase()),
    );

    if (missingAccepted.length > 0) {
      for (const inv of missingAccepted) {
        const level =
          inv.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM";
        const perms = normalizePermissions(level, inv.permissions);
        const scoped =
          level === "VC_REGISTRAR"
            ? []
            : Array.isArray(inv.scopedDepartmentIds)
              ? (inv.scopedDepartmentIds as unknown[]).filter(
                  (id): id is number => typeof id === "number",
                )
              : inv.departmentId
                ? [inv.departmentId]
                : [];

        const memberCode = await generateNextMemberCode(
          ctx.institute.id,
          ctx.institute.shortTag,
        );

        await db
          .insert(instituteMembers)
          .values({
            instituteId: ctx.institute.id,
            memberCode,
            roleId: inv.roleId ?? null,
            roleName: inv.roleName ?? null,
            hasCustomAccess: inv.hasCustomAccess ?? false,
            email: inv.invitedEmail.trim().toLowerCase(),
            designation: inv.designation,
            accessLevel: level,
            permissions: perms,
            scopedDepartmentIds: scoped,
            isCreator: false,
          })
          .onConflictDoNothing();
      }

      members = await db
        .select()
        .from(instituteMembers)
        .where(eq(instituteMembers.instituteId, ctx.institute.id))
        .orderBy(desc(instituteMembers.isCreator), instituteMembers.createdAt);
    }

    const missingCodeMembers = [...members]
      .filter((m) => !m.memberCode)
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );

    if (missingCodeMembers.length > 0) {
      for (const m of missingCodeMembers) {
        const nextCode = await generateNextMemberCode(
          ctx.institute.id,
          ctx.institute.shortTag,
        );
        await db
          .update(instituteMembers)
          .set({ memberCode: nextCode })
          .where(eq(instituteMembers.id, m.id));
      }

      members = await db
        .select()
        .from(instituteMembers)
        .where(eq(instituteMembers.instituteId, ctx.institute.id))
        .orderBy(desc(instituteMembers.isCreator), instituteMembers.createdAt);
    }
  }

  let roles: (typeof instituteRoles.$inferSelect)[] = [];
  if (
    ctx.institute.validationStatus === "VALIDATED" &&
    (ctx.permissions.rolesAccess.view || ctx.permissions.members.view)
  ) {
    roles = await db
      .select()
      .from(instituteRoles)
      .where(eq(instituteRoles.instituteId, ctx.institute.id))
      .orderBy(asc(instituteRoles.createdAt));

    if (roles.length === 0) {
      await db
        .insert(instituteRoles)
        .values({
          instituteId: ctx.institute.id,
          name: "Vice-Chancellor / Registrar",
          description:
            "Full access across all institute sections and departments",
          accessLevel: "VC_REGISTRAR",
          permissions: FULL_PERMISSIONS,
          scopedDepartmentIds: [],
        })
        .onConflictDoNothing();

      roles = await db
        .select()
        .from(instituteRoles)
        .where(eq(instituteRoles.instituteId, ctx.institute.id))
        .orderBy(asc(instituteRoles.createdAt));
    }
  }

  const canViewSensitive =
    isInstituteTopAdmin(ctx) || Boolean(ctx.permissions.activity.showSensitive);
  let visibleActivities: ReturnType<
    typeof sanitizeActivityForViewer<typeof instituteActivities.$inferSelect>
  >[] = [];
  if (
    ctx.institute.validationStatus === "VALIDATED" &&
    ctx.permissions.activity.view
  ) {
    const rawActivities = await db
      .select()
      .from(instituteActivities)
      .where(eq(instituteActivities.instituteId, ctx.institute.id))
      .orderBy(desc(instituteActivities.createdAt))
      .limit(200);

    const isTopAdmin = isInstituteTopAdmin(ctx);

    const filteredActivities = isTopAdmin
      ? rawActivities
      : ctx.scopedDepartmentIds.length === 0
        ? []
        : rawActivities.filter(
            (act) =>
              act.departmentId !== null &&
              canViewActivity(ctx, act.departmentId, allDepts),
          );
    visibleActivities = filteredActivities.map((row) =>
      sanitizeActivityForViewer(row, canViewSensitive),
    );
  }

  const joinRequests =
    ctx.institute.validationStatus === "VALIDATED" &&
    (ctx.permissions.members.view || ctx.permissions.rolesAccess.view)
      ? await db
          .select({
            id: instituteJoinRequests.id,
            instituteId: instituteJoinRequests.instituteId,
            applicantEmail: instituteJoinRequests.applicantEmail,
            applicantName: instituteJoinRequests.applicantName,
            status: instituteJoinRequests.status,
            assignedDepartmentId: instituteJoinRequests.assignedDepartmentId,
            assignedDepartmentName: instituteDepartments.name,
            assignedRoleId: instituteJoinRequests.assignedRoleId,
            assignedRoleName: instituteJoinRequests.assignedRoleName,
            respondedByEmail: instituteJoinRequests.respondedByEmail,
            respondedAt: instituteJoinRequests.respondedAt,
            createdAt: instituteJoinRequests.createdAt,
          })
          .from(instituteJoinRequests)
          .leftJoin(
            instituteDepartments,
            eq(
              instituteJoinRequests.assignedDepartmentId,
              instituteDepartments.id,
            ),
          )
          .where(eq(instituteJoinRequests.instituteId, ctx.institute.id))
          .orderBy(
            desc(instituteJoinRequests.createdAt),
            desc(instituteJoinRequests.id),
          )
      : [];

  const allMasterCourses = await ensureMasterCourses();

  const [creatorMember] = await db
    .select({ photoUrl: instituteMembers.photoUrl })
    .from(instituteMembers)
    .where(
      and(
        eq(instituteMembers.instituteId, ctx.institute.id),
        eq(instituteMembers.isCreator, true),
      ),
    )
    .limit(1);

  const deptScoped = isDepartmentScoped(ctx);
  const visibleInvites = deptScoped
    ? invites.filter((inv) => {
        const invScope = extractDepartmentIds(inv.scopedDepartmentIds);
        const deptIdMatches =
          inv.departmentId !== null &&
          canAccessDepartment(ctx, inv.departmentId, allDepts);
        return (
          inv.accessLevel === "CUSTOM" &&
          (deptIdMatches ||
            overlapsAccessibleDepartments(
              ctx,
              inv.accessLevel,
              invScope,
              allDepts,
            ))
        );
      })
    : invites;

  const visibleMembers = deptScoped
    ? members.filter((m) =>
        overlapsAccessibleDepartments(
          ctx,
          m.accessLevel,
          extractDepartmentIds(m.scopedDepartmentIds),
          allDepts,
        ),
      )
    : members;

  const visibleRoles = deptScoped
    ? roles.filter((r) =>
        overlapsAccessibleDepartments(
          ctx,
          r.accessLevel,
          extractDepartmentIds(r.scopedDepartmentIds),
          allDepts,
        ),
      )
    : roles;

  const visibleJoinRequests = deptScoped
    ? joinRequests.filter((jr) =>
        jr.status === "PENDING"
          ? ctx.permissions.members.manage
          : jr.assignedDepartmentId !== null &&
            canAccessDepartment(ctx, jr.assignedDepartmentId, allDepts),
      )
    : joinRequests;

  const allPublishedScholarships =
    ctx.institute.validationStatus === "VALIDATED"
      ? await db
          .select({
            id: scholarships.id,
            title: scholarships.title,
            description: scholarships.description,
            sponsor: scholarships.sponsor,
            amountType: scholarships.amountType,
            percentage: scholarships.percentage,
            flatAmount: scholarships.flatAmount,
            flatCurrency: scholarships.flatCurrency,
            eligibleInstituteIds: scholarships.eligibleInstituteIds,
            eligibleMasterCourseIds: scholarships.eligibleMasterCourseIds,
          })
          .from(scholarships)
          .where(eq(scholarships.isPublished, true))
      : [];

  const instituteScholarships = allPublishedScholarships
    .filter((s) => {
      const ids = Array.isArray(s.eligibleInstituteIds)
        ? (s.eligibleInstituteIds as unknown[])
        : [];
      return ids.includes(ctx.institute.id);
    })
    .map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      sponsor: s.sponsor,
      amountType: s.amountType,
      percentage: s.percentage,
      flatAmount: s.flatAmount,
      flatCurrency: s.flatCurrency,
      eligibleMasterCourseIds: Array.isArray(s.eligibleMasterCourseIds)
        ? (s.eligibleMasterCourseIds as unknown[]).filter(
            (x): x is number => typeof x === "number",
          )
        : [],
    }));

  return NextResponse.json({
    institute: {
      ...ctx.institute,
      reviewComment: ctx.institute.reviewRequired
        ? ctx.institute.reviewComment
        : null,
    },
    creatorPhotoUrl: creatorMember?.photoUrl ?? null,
    departments: visibleDepts,
    allDepartments: deptScoped ? visibleDepts : allDepts,
    courses: visibleCourses,
    courseSubjects: visibleSubjects,
    masterCourses: allMasterCourses,
    scholarships: instituteScholarships,
    invitations: visibleInvites,
    joinRequests: visibleJoinRequests,
    myJoinRequests: [],
    members: visibleMembers,
    roles: visibleRoles,
    activities: visibleActivities,
    rbac: {
      accessLevel: ctx.accessLevel,
      isSuperAdmin: ctx.isSuperAdmin,
      permissions: ctx.permissions,
      scopedDepartmentIds: ctx.scopedDepartmentIds,
    },
  });
  }, { instituteId: ctx.institute.id });
  });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || session.portal !== "INSTITUTE") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const burst = await checkWriteBurstGuard({
      key: `inst-onboarding-post:${session.userId}`,
      maxInWindow: 5,
      windowSec: 10,
    });
    if (!burst.allowed) {
      return NextResponse.json(
        { error: "Too many concurrent submissions. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(burst.retryAfterSec) } },
      );
    }

    const idem = await claimIdempotencyKey(
      `inst-onboarding-post:${session.userId}`,
      req.headers.get("idempotency-key"),
    );
    if (!idem.ok) {
      return NextResponse.json({ error: idem.error }, { status: 409 });
    }

    return await withSessionRls(session, async () => {
    const email = session.email.trim().toLowerCase();
    const existing = await db
      .select()
      .from(institutes)
      .where(eq(institutes.ownerEmail, email))
      .limit(1);

    const reviewTarget =
      existing.length > 0 && existing[0].reviewRequired ? existing[0] : null;

    if (existing.length > 0 && !reviewTarget) {
      return NextResponse.json(
        { error: "Onboarding form already submitted for this account." },
        { status: 409 },
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = OnboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        formatZodError(parsed.error, "Invalid onboarding form"),
        { status: 400 },
      );
    }

    const countryCode = generateTwoLetterCode(parsed.data.country, true);
    const stateCode = generateTwoLetterCode(parsed.data.state);
    const cityCode = generateTwoLetterCode(parsed.data.city);

    const fallbackId = sanitizeFolderId(
      session.userId || email.split("@")[0] || "user",
    );
    const allowedInstPrefixes = [`gcec/institute/${fallbackId}/`];
    if (reviewTarget?.instituteCode) {
      allowedInstPrefixes.push(
        `gcec/institute/${sanitizeFolderId(reviewTarget.instituteCode)}/`,
      );
    }

    const nextInstPhoto = parsed.data.institutePhotoUrl.trim();
    const nextStaffPhoto = parsed.data.staffPhotoUrl.trim();

    if (reviewTarget) {
      const [existingCreator] = await db
        .select({
          id: instituteMembers.id,
          memberCode: instituteMembers.memberCode,
          photoUrl: instituteMembers.photoUrl,
        })
        .from(instituteMembers)
        .where(
          and(
            eq(instituteMembers.instituteId, reviewTarget.id),
            eq(instituteMembers.isCreator, true),
          ),
        )
        .limit(1);

      const allowedStaffPrefixes = [`gcec/staff/${fallbackId}/`];
      if (existingCreator?.memberCode) {
        allowedStaffPrefixes.push(
          `gcec/staff/${sanitizeFolderId(existingCreator.memberCode)}/`,
        );
      }

      if (
        !matchesAnyPrefix(
          extractGcecCloudinaryImagePublicId(nextInstPhoto),
          allowedInstPrefixes,
        )
      ) {
        return NextResponse.json(
          { error: "Institute photo must belong to your own upload folder." },
          { status: 400 },
        );
      }
      if (
        !matchesAnyPrefix(
          extractGcecCloudinaryImagePublicId(nextStaffPhoto),
          allowedStaffPrefixes,
        )
      ) {
        return NextResponse.json(
          { error: "Onboarding staff photo must belong to your own upload folder." },
          { status: 400 },
        );
      }

      const updated = await db.transaction(async (tx) => {
        const [instRow] = await tx
          .update(institutes)
          .set({
            name: parsed.data.name.trim(),
            registrarPhone: parsed.data.registrarPhone.trim(),
            website: parsed.data.website?.trim() || null,
            address: parsed.data.address.trim(),
            country: parsed.data.country.trim(),
            state: parsed.data.state.trim(),
            city: parsed.data.city.trim(),
            pincode: parsed.data.pincode.trim(),
            countryCode,
            stateCode,
            cityCode,
            photoUrl: nextInstPhoto,
            documents: parsed.data.documents,
            validationStatus: "PENDING_VALIDATION",
            isActive: false,
            reviewRequired: false,
            reviewComment: null,
            reviewMarkedAt: null,
          })
          .where(
            and(
              eq(institutes.id, reviewTarget.id),
              eq(institutes.reviewRequired, true),
            ),
          )
          .returning();

        if (!instRow) return null;

        if (existingCreator) {
          await tx
            .update(instituteMembers)
            .set({ photoUrl: nextStaffPhoto })
            .where(eq(instituteMembers.id, existingCreator.id));
        }

        return instRow;
      });

      if (!updated) {
        return NextResponse.json(
          { error: "Onboarding form already submitted for this account." },
          { status: 409 },
        );
      }

      if (reviewTarget.photoUrl && reviewTarget.photoUrl !== nextInstPhoto) {
        void deleteProcessedImageSetsByUrls(
          [reviewTarget.photoUrl],
          allowedInstPrefixes,
        ).catch(() => {});
      }
      if (
        existingCreator?.photoUrl &&
        existingCreator.photoUrl !== nextStaffPhoto
      ) {
        void deleteProcessedImageSetsByUrls(
          [existingCreator.photoUrl],
          allowedStaffPrefixes,
        ).catch(() => {});
      }

      return NextResponse.json({
        ok: true,
        institute: { ...updated, reviewComment: null },
        resubmitted: true,
      });
    }

    const allowedStaffPrefixes = [`gcec/staff/${fallbackId}/`];
    if (
      !matchesAnyPrefix(
        extractGcecCloudinaryImagePublicId(nextInstPhoto),
        allowedInstPrefixes,
      )
    ) {
      return NextResponse.json(
        { error: "Institute photo must belong to your own upload folder." },
        { status: 400 },
      );
    }
    if (
      !matchesAnyPrefix(
        extractGcecCloudinaryImagePublicId(nextStaffPhoto),
        allowedStaffPrefixes,
      )
    ) {
      return NextResponse.json(
        { error: "Onboarding staff photo must belong to your own upload folder." },
        { status: 400 },
      );
    }

    const year = 2026;
    const academicYear = 26;
    const shortTag = await resolveUniqueShortTag(parsed.data.name, academicYear);
    const instituteCode = formatInstituteId({
      instituteTag: shortTag,
      countryCode,
      stateCode,
      cityCode,
      year,
    });

    const created = await db.transaction(async (tx) => {
      const [already] = await tx
        .select({ id: institutes.id })
        .from(institutes)
        .where(eq(institutes.ownerEmail, email))
        .limit(1);

      if (already) return null;

      const [instRow] = await tx
        .insert(institutes)
        .values({
          instituteCode,
          shortTag,
          name: parsed.data.name.trim(),
          ownerEmail: email,
          officialName: session.name,
          registrarPhone: parsed.data.registrarPhone.trim(),
          website: parsed.data.website?.trim() || null,
          address: parsed.data.address.trim(),
          country: parsed.data.country.trim(),
          state: parsed.data.state.trim(),
          city: parsed.data.city.trim(),
          pincode: parsed.data.pincode.trim(),
          countryCode,
          stateCode,
          cityCode,
          academicYear,
          validationStatus: "PENDING_VALIDATION",
          photoUrl: nextInstPhoto,
          documents: parsed.data.documents,
          isActive: false,
        })
        .returning();

      // Assign Super-Admin privileges to the institute creator
      await tx
        .insert(instituteMembers)
        .values({
          instituteId: instRow.id,
          memberCode: formatMemberId({ instituteTag: shortTag, sequence: 1 }),
          email,
          fullName: session.name,
          photoUrl: nextStaffPhoto,
          designation: "Institute Super-Admin (Creator)",
          accessLevel: "SUPER_ADMIN",
          permissions: FULL_PERMISSIONS,
          scopedDepartmentIds: [],
          isCreator: true,
        })
        .onConflictDoNothing();

      return instRow;
    });

    if (!created) {
      return NextResponse.json(
        { error: "Onboarding form already submitted for this account." },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, institute: created });
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        { error: "Onboarding form already submitted for this account." },
        { status: 409 },
      );
    }
    console.error("Institute onboarding error:", err);
    return NextResponse.json(
      {
        error:
          "Unable to complete institute onboarding. Please verify your details and try again.",
      },
      { status: 500 },
    );
  }
}
