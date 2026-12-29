import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { withRlsContext } from "@/db/rls";
import {
  instituteActivities,
  instituteInvitations,
  instituteMembers,
  institutes,
} from "@/db/schema";
import { formatMemberId } from "@/lib/id-generator";
import {
  mergeActivitySection,
  mergeSection,
  type ActivitySectionPermission,
} from "@/lib/rbac-utils";
import { captureRequestAuditContext } from "@/lib/activity-metadata";

export type InstituteAccessLevel = "SUPER_ADMIN" | "VC_REGISTRAR" | "CUSTOM";

export interface SectionPermission {
  view: boolean;
  manage: boolean;
}

export interface InstitutePermissions {
  departments: SectionPermission;
  courses: SectionPermission;
  members: SectionPermission;
  referredStudents: SectionPermission;
  rolesAccess: SectionPermission;
  activity: ActivitySectionPermission;
  sessions: SectionPermission;
}

export const FULL_PERMISSIONS: InstitutePermissions = {
  departments: { view: true, manage: true },
  courses: { view: true, manage: true },
  members: { view: true, manage: true },
  referredStudents: { view: true, manage: true },
  rolesAccess: { view: true, manage: true },
  activity: { view: true, manage: true, showSensitive: true },
  sessions: { view: true, manage: true },
};

export const DEFAULT_CUSTOM_PERMISSIONS: InstitutePermissions = {
  departments: { view: true, manage: false },
  courses: { view: true, manage: false },
  members: { view: false, manage: false },
  referredStudents: { view: true, manage: false },
  rolesAccess: { view: false, manage: false },
  activity: { view: false, manage: false, showSensitive: false },
  sessions: { view: false, manage: false },
};

export function normalizePermissions(
  accessLevel: string,
  raw?: unknown,
): InstitutePermissions {
  if (accessLevel === "SUPER_ADMIN" || accessLevel === "VC_REGISTRAR") {
    return FULL_PERMISSIONS;
  }
  if (!raw || typeof raw !== "object") {
    return DEFAULT_CUSTOM_PERMISSIONS;
  }
  const obj = raw as Record<string, unknown>;
  return {
    departments: mergeSection(
      DEFAULT_CUSTOM_PERMISSIONS.departments,
      obj.departments,
    ),
    courses: mergeSection(DEFAULT_CUSTOM_PERMISSIONS.courses, obj.courses),
    members: mergeSection(DEFAULT_CUSTOM_PERMISSIONS.members, obj.members),
    referredStudents: mergeSection(
      DEFAULT_CUSTOM_PERMISSIONS.referredStudents,
      obj.referredStudents,
    ),
    rolesAccess: mergeSection(
      DEFAULT_CUSTOM_PERMISSIONS.rolesAccess,
      obj.rolesAccess,
    ),
    activity: mergeActivitySection(
      DEFAULT_CUSTOM_PERMISSIONS.activity,
      obj.activity,
    ),
    sessions: mergeSection(DEFAULT_CUSTOM_PERMISSIONS.sessions, obj.sessions),
  };
}

export function permissionsDiffer(
  levelA: string,
  permsA: unknown,
  scopeA: number[],
  levelB: string,
  permsB: unknown,
  scopeB: number[],
): boolean {
  const normLevelA =
    levelA === "SUPER_ADMIN" || levelA === "VC_REGISTRAR"
      ? "VC_REGISTRAR"
      : "CUSTOM";
  const normLevelB =
    levelB === "SUPER_ADMIN" || levelB === "VC_REGISTRAR"
      ? "VC_REGISTRAR"
      : "CUSTOM";
  if (normLevelA !== normLevelB) return true;
  if (normLevelA === "VC_REGISTRAR") return false;

  const a = normalizePermissions(normLevelA, permsA);
  const b = normalizePermissions(normLevelB, permsB);
  const keys: (keyof InstitutePermissions)[] = [
    "departments",
    "courses",
    "members",
    "referredStudents",
    "rolesAccess",
    "activity",
    "sessions",
  ];
  for (const key of keys) {
    if (a[key].view !== b[key].view || a[key].manage !== b[key].manage) {
      return true;
    }
  }
  if (
    Boolean(a.activity.showSensitive) !== Boolean(b.activity.showSensitive)
  ) {
    return true;
  }

  const sortedA = [...new Set(scopeA)].sort((x, y) => x - y);
  const sortedB = [...new Set(scopeB)].sort((x, y) => x - y);
  if (sortedA.length !== sortedB.length) return true;
  return sortedA.some((id, idx) => id !== sortedB[idx]);
}

export function formatRoleTag(opts: {
  roleName?: string | null;
  accessLevel: string;
  isCreator?: boolean;
  hasCustomAccess?: boolean;
}): string {
  if (opts.roleName) {
    return `${opts.roleName}${opts.hasCustomAccess ? " (custom)" : ""}`;
  }
  if (opts.accessLevel === "SUPER_ADMIN") {
    return "Institute Super-Admin";
  }
  if (opts.accessLevel === "VC_REGISTRAR") {
    return "VC / Registrar";
  }
  return "Custom Access";
}

export interface ResolvedInstituteContext {
  institute: typeof institutes.$inferSelect;
  member: typeof instituteMembers.$inferSelect | null;
  isSuperAdmin: boolean;
  accessLevel: InstituteAccessLevel;
  permissions: InstitutePermissions;
  scopedDepartmentIds: number[];
}

export async function generateNextMemberCode(
  instituteId: number,
  instituteShortTag: string,
): Promise<string> {
  const rows = await db
    .select({ memberCode: instituteMembers.memberCode })
    .from(instituteMembers)
    .where(eq(instituteMembers.instituteId, instituteId));

  let maxSeq = 0;
  for (const r of rows) {
    if (!r.memberCode) continue;
    const match = /-MEM-(\d+)$/i.exec(r.memberCode);
    if (match) {
      const val = Number.parseInt(match[1], 10);
      if (Number.isFinite(val) && val > maxSeq) maxSeq = val;
    }
  }

  return formatMemberId({
    instituteTag: instituteShortTag,
    sequence: maxSeq + 1,
  });
}

export async function resolveInstituteContext(
  rawEmail: string,
): Promise<ResolvedInstituteContext | null> {
  const email = rawEmail.trim().toLowerCase();

  return withRlsContext(
    { mode: "user", portal: "INSTITUTE", userEmail: email },
    async () => {
      const [ownedInstitute] = await db
        .select()
        .from(institutes)
        .where(eq(institutes.ownerEmail, email))
        .limit(1);

      if (ownedInstitute) {
        return withRlsContext(
          {
            mode: "user",
            portal: "INSTITUTE",
            userEmail: email,
            instituteId: ownedInstitute.id,
          },
          async () => {
            const [existingCreator] = await db
              .select()
              .from(instituteMembers)
              .where(
                and(
                  eq(instituteMembers.instituteId, ownedInstitute.id),
                  eq(instituteMembers.email, email),
                ),
              )
              .limit(1);

            let creatorMember = existingCreator ?? null;
            if (!creatorMember) {
              const [existingSuperAdmin] = await db
                .select({ id: instituteMembers.id })
                .from(instituteMembers)
                .where(
                  and(
                    eq(instituteMembers.instituteId, ownedInstitute.id),
                    eq(instituteMembers.accessLevel, "SUPER_ADMIN"),
                  ),
                )
                .limit(1);

              const memberCode = await generateNextMemberCode(
                ownedInstitute.id,
                ownedInstitute.shortTag,
              );
              creatorMember =
                (
                  await db
                    .insert(instituteMembers)
                    .values({
                      instituteId: ownedInstitute.id,
                      memberCode,
                      email,
                      fullName: ownedInstitute.officialName ?? null,
                      designation: existingSuperAdmin
                        ? "VC / Registrar"
                        : "Institute Super-Admin (Creator)",
                      accessLevel: existingSuperAdmin ? "VC_REGISTRAR" : "SUPER_ADMIN",
                      permissions: FULL_PERMISSIONS,
                      scopedDepartmentIds: [],
                      isCreator: !existingSuperAdmin,
                    })
                    .onConflictDoNothing()
                    .returning()
                )[0] ?? null;
            }

            const ownerLevel: InstituteAccessLevel =
              creatorMember?.accessLevel === "SUPER_ADMIN" || !creatorMember
                ? "SUPER_ADMIN"
                : creatorMember.accessLevel === "VC_REGISTRAR"
                  ? "VC_REGISTRAR"
                  : "CUSTOM";
            const ownerScoped = Array.isArray(creatorMember?.scopedDepartmentIds)
              ? (creatorMember.scopedDepartmentIds as unknown[]).filter(
                  (id): id is number => typeof id === "number",
                )
              : [];

            return {
              institute: ownedInstitute,
              member: creatorMember ?? null,
              isSuperAdmin: ownerLevel === "SUPER_ADMIN",
              accessLevel: ownerLevel,
              permissions: normalizePermissions(
                ownerLevel,
                creatorMember?.permissions ?? FULL_PERMISSIONS,
              ),
              scopedDepartmentIds:
                ownerLevel === "SUPER_ADMIN" || ownerLevel === "VC_REGISTRAR"
                  ? []
                  : ownerScoped,
            };
          },
        );
      }

      const [memberRow] = await db
        .select()
        .from(instituteMembers)
        .where(eq(instituteMembers.email, email))
        .orderBy(desc(instituteMembers.updatedAt))
        .limit(1);

      if (memberRow) {
        const [inst] = await withRlsContext(
          {
            mode: "user",
            portal: "INSTITUTE",
            userEmail: email,
            instituteId: memberRow.instituteId,
          },
          () =>
            db
              .select()
              .from(institutes)
              .where(eq(institutes.id, memberRow.instituteId))
              .limit(1),
        );

        if (inst) {
          const level = (
            memberRow.accessLevel === "SUPER_ADMIN"
              ? "SUPER_ADMIN"
              : memberRow.accessLevel === "VC_REGISTRAR"
                ? "VC_REGISTRAR"
                : "CUSTOM"
          ) as InstituteAccessLevel;

          const scoped = Array.isArray(memberRow.scopedDepartmentIds)
            ? (memberRow.scopedDepartmentIds as unknown[]).filter(
                (id): id is number => typeof id === "number",
              )
            : [];

          return {
            institute: inst,
            member: memberRow,
            isSuperAdmin: level === "SUPER_ADMIN",
            accessLevel: level,
            permissions: normalizePermissions(level, memberRow.permissions),
            scopedDepartmentIds:
              level === "SUPER_ADMIN" || level === "VC_REGISTRAR" ? [] : scoped,
          };
        }
      }

      // Backward compatibility for invitations accepted prior to institute_members
      const [acceptedInvite] = await db
        .select()
        .from(instituteInvitations)
        .where(
          and(
            eq(instituteInvitations.invitedEmail, email),
            eq(instituteInvitations.status, "ACCEPTED"),
          ),
        )
        .orderBy(desc(instituteInvitations.respondedAt))
        .limit(1);

      if (!acceptedInvite) return null;

      return withRlsContext(
        {
          mode: "user",
          portal: "INSTITUTE",
          userEmail: email,
          instituteId: acceptedInvite.instituteId,
        },
        async () => {
          const [inst] = await db
            .select()
            .from(institutes)
            .where(eq(institutes.id, acceptedInvite.instituteId))
            .limit(1);

          if (!inst) return null;

          const level: InstituteAccessLevel =
            acceptedInvite.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM";
          const perms = normalizePermissions(level, acceptedInvite.permissions);
          const inviteScoped = Array.isArray(acceptedInvite.scopedDepartmentIds)
            ? (acceptedInvite.scopedDepartmentIds as unknown[]).filter(
                (id): id is number => typeof id === "number",
              )
            : acceptedInvite.departmentId
              ? [acceptedInvite.departmentId]
              : [];

          const [existingByEmail] = await db
            .select({ memberCode: instituteMembers.memberCode })
            .from(instituteMembers)
            .where(
              and(
                eq(instituteMembers.instituteId, inst.id),
                eq(instituteMembers.email, email),
              ),
            )
            .limit(1);

          const memberCode =
            existingByEmail?.memberCode ??
            (await generateNextMemberCode(inst.id, inst.shortTag));

          const [inserted] = await db
            .insert(instituteMembers)
            .values({
              instituteId: inst.id,
              memberCode,
              roleId: acceptedInvite.roleId ?? null,
              roleName: acceptedInvite.roleName ?? null,
              hasCustomAccess: acceptedInvite.hasCustomAccess ?? false,
              email,
              designation: acceptedInvite.designation,
              accessLevel: level,
              permissions: perms,
              scopedDepartmentIds: level === "VC_REGISTRAR" ? [] : inviteScoped,
              isCreator: false,
            })
            .onConflictDoUpdate({
              target: [instituteMembers.instituteId, instituteMembers.email],
              set: {
                roleId: acceptedInvite.roleId ?? null,
                roleName: acceptedInvite.roleName ?? null,
                hasCustomAccess: acceptedInvite.hasCustomAccess ?? false,
                designation: acceptedInvite.designation,
                accessLevel: level,
                permissions: perms,
                scopedDepartmentIds: level === "VC_REGISTRAR" ? [] : inviteScoped,
                updatedAt: new Date(),
              },
            })
            .returning();

          return {
            institute: inst,
            member: inserted ?? null,
            isSuperAdmin: false,
            accessLevel: level,
            permissions: perms,
            scopedDepartmentIds: level === "VC_REGISTRAR" ? [] : inviteScoped,
          };
        },
      );
    },
  );
}

/**
 * Returns true if the caller may access `departmentId`.
 * Top admins (`SUPER_ADMIN`, `VC_REGISTRAR`) and unscoped roles have full access.
 * Assigning a parent department automatically grants access to its child sub-departments.
 */
export function canAccessDepartment(
  ctx: Pick<
    ResolvedInstituteContext,
    "accessLevel" | "scopedDepartmentIds"
  >,
  departmentId: number,
  allDepartments: { id: number; parentDepartmentId: number | null }[],
): boolean {
  if (
    ctx.accessLevel === "SUPER_ADMIN" ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.scopedDepartmentIds.length === 0
  ) {
    return true;
  }
  if (ctx.scopedDepartmentIds.includes(departmentId)) {
    return true;
  }
  const dept = allDepartments.find((d) => d.id === departmentId);
  if (
    dept?.parentDepartmentId &&
    ctx.scopedDepartmentIds.includes(dept.parentDepartmentId)
  ) {
    return true;
  }
  return false;
}

/** Top admins bypass all department-level scoping and see institute-wide data/logs. */
export function isInstituteTopAdmin(
  ctx: Pick<ResolvedInstituteContext, "accessLevel">,
): boolean {
  return ctx.accessLevel === "SUPER_ADMIN" || ctx.accessLevel === "VC_REGISTRAR";
}

/** True for custom roles that are restricted to one or more assigned departments. */
export function isDepartmentScoped(
  ctx: Pick<
    ResolvedInstituteContext,
    "accessLevel" | "scopedDepartmentIds"
  >,
): boolean {
  return !isInstituteTopAdmin(ctx) && ctx.scopedDepartmentIds.length > 0;
}

export function extractDepartmentIds(raw: unknown): number[] {
  return Array.isArray(raw)
    ? raw.filter((id): id is number => typeof id === "number")
    : [];
}

export function getAccessibleDepartmentIds(
  ctx: Pick<
    ResolvedInstituteContext,
    "accessLevel" | "scopedDepartmentIds"
  >,
  allDepartments: { id: number; parentDepartmentId: number | null }[],
): number[] {
  return allDepartments
    .filter((d) => canAccessDepartment(ctx, d.id, allDepartments))
    .map((d) => d.id);
}

/** Strict management check: ALL departments assigned to a target must be inside the actor's scope. */
export function isScopedTargetWithinAccess(
  ctx: Pick<
    ResolvedInstituteContext,
    "accessLevel" | "scopedDepartmentIds"
  >,
  targetAccessLevel: string,
  targetDepartmentIds: number[],
  allDepartments: { id: number; parentDepartmentId: number | null }[],
): boolean {
  if (!isDepartmentScoped(ctx)) {
    return true;
  }
  if (
    targetAccessLevel === "SUPER_ADMIN" ||
    targetAccessLevel === "VC_REGISTRAR" ||
    targetDepartmentIds.length === 0
  ) {
    return false;
  }
  return targetDepartmentIds.every((id) =>
    canAccessDepartment(ctx, id, allDepartments),
  );
}

/** View check: returns true if the target shares at least one department with the actor's scope. */
export function overlapsAccessibleDepartments(
  ctx: Pick<
    ResolvedInstituteContext,
    "accessLevel" | "scopedDepartmentIds"
  >,
  targetAccessLevel: string,
  targetDepartmentIds: number[],
  allDepartments: { id: number; parentDepartmentId: number | null }[],
): boolean {
  if (!isDepartmentScoped(ctx)) {
    return true;
  }
  if (
    targetAccessLevel === "SUPER_ADMIN" ||
    targetAccessLevel === "VC_REGISTRAR" ||
    targetDepartmentIds.length === 0
  ) {
    return false;
  }
  return targetDepartmentIds.some((id) =>
    canAccessDepartment(ctx, id, allDepartments),
  );
}

export async function recordInstituteActivity(params: {
  instituteId: number;
  actorEmail: string;
  actorName?: string | null;
  actorMemberCode?: string | null;
  action: string;
  entityType:
    | "DEPARTMENT"
    | "COURSE"
    | "SUBJECT"
    | "MEMBER"
    | "INVITATION"
    | "ROLE"
    | "DOCUMENT";
  entityLabel: string;
  departmentId?: number | null;
  details?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const audit = await captureRequestAuditContext(params.metadata);
    await db.insert(instituteActivities).values({
      instituteId: params.instituteId,
      actorEmail: params.actorEmail.trim().toLowerCase(),
      actorName: params.actorName ?? null,
      actorMemberCode: params.actorMemberCode ?? null,
      action: params.action,
      entityType: params.entityType,
      entityLabel: params.entityLabel,
      departmentId: params.departmentId ?? null,
      details: params.details ?? null,
      ipAddress: audit.ipAddress,
      userAgent: audit.userAgent,
      sessionId: audit.sessionId,
      metadata: audit.metadata,
    });
  } catch (err) {
    console.error("[audit] recordInstituteActivity failed:", {
      instituteId: params.instituteId,
      action: params.action,
      entityType: params.entityType,
      actorEmail: params.actorEmail,
      err,
    });
  }
}

export function canViewActivity(
  ctx: Pick<
    ResolvedInstituteContext,
    "accessLevel" | "permissions" | "scopedDepartmentIds"
  >,
  activityDepartmentId: number | null,
  allDepartments: { id: number; parentDepartmentId: number | null }[],
): boolean {
  if (!ctx.permissions.activity.view) {
    return false;
  }
  if (
    ctx.accessLevel === "SUPER_ADMIN" ||
    ctx.accessLevel === "VC_REGISTRAR" ||
    ctx.scopedDepartmentIds.length === 0
  ) {
    return true;
  }
  if (activityDepartmentId === null) {
    return false;
  }
  return canAccessDepartment(ctx, activityDepartmentId, allDepartments);
}
