import { and, asc, desc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import {
  a2aActivities,
  a2aDepartments,
  a2aRoles,
  a2aStaffInvitations,
  a2aStaffMembers,
  users,
} from "@/db/schema";

export type A2AAccessLevel = "SUPER_ADMIN" | "CUSTOM";

export interface A2ASectionPermission {
  view: boolean;
  manage: boolean;
}

export interface A2APermissions {
  students: A2ASectionPermission;
  institutes: A2ASectionPermission;
  scholarships: A2ASectionPermission;
  staff: A2ASectionPermission;
  rolesAccess: A2ASectionPermission;
  activity: A2ASectionPermission;
}

export const A2A_FULL_PERMISSIONS: A2APermissions = {
  students: { view: true, manage: true },
  institutes: { view: true, manage: true },
  scholarships: { view: true, manage: true },
  staff: { view: true, manage: true },
  rolesAccess: { view: true, manage: true },
  activity: { view: true, manage: true },
};

export const A2A_DEFAULT_CUSTOM_PERMISSIONS: A2APermissions = {
  students: { view: true, manage: false },
  institutes: { view: true, manage: false },
  scholarships: { view: true, manage: false },
  staff: { view: false, manage: false },
  rolesAccess: { view: false, manage: false },
  activity: { view: false, manage: false },
};

export const A2A_NO_PERMISSIONS: A2APermissions = {
  students: { view: false, manage: false },
  institutes: { view: false, manage: false },
  scholarships: { view: false, manage: false },
  staff: { view: false, manage: false },
  rolesAccess: { view: false, manage: false },
  activity: { view: false, manage: false },
};

function mergeSection(
  base: A2ASectionPermission,
  raw: unknown,
): A2ASectionPermission {
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const manage = typeof obj.manage === "boolean" ? obj.manage : base.manage;
  const view =
    manage || (typeof obj.view === "boolean" ? obj.view : base.view);
  return { view, manage };
}

export function normalizeA2APermissions(
  accessLevel: string,
  raw?: unknown,
): A2APermissions {
  if (accessLevel === "SUPER_ADMIN") {
    return A2A_FULL_PERMISSIONS;
  }
  if (!raw || typeof raw !== "object") {
    return A2A_DEFAULT_CUSTOM_PERMISSIONS;
  }
  const obj = raw as Record<string, unknown>;
  return {
    students: mergeSection(
      A2A_DEFAULT_CUSTOM_PERMISSIONS.students,
      obj.students,
    ),
    institutes: mergeSection(
      A2A_DEFAULT_CUSTOM_PERMISSIONS.institutes,
      obj.institutes,
    ),
    scholarships: mergeSection(
      A2A_DEFAULT_CUSTOM_PERMISSIONS.scholarships,
      obj.scholarships,
    ),
    staff: mergeSection(A2A_DEFAULT_CUSTOM_PERMISSIONS.staff, obj.staff),
    rolesAccess: mergeSection(
      A2A_DEFAULT_CUSTOM_PERMISSIONS.rolesAccess,
      obj.rolesAccess,
    ),
    activity: mergeSection(
      A2A_DEFAULT_CUSTOM_PERMISSIONS.activity,
      obj.activity,
    ),
  };
}

export function a2aPermissionsDiffer(
  levelA: string,
  permsA: unknown,
  scopeA: number[],
  levelB: string,
  permsB: unknown,
  scopeB: number[],
): boolean {
  const normA = levelA === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM";
  const normB = levelB === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM";
  if (normA !== normB) return true;
  if (normA === "SUPER_ADMIN") return false;

  const a = normalizeA2APermissions(normA, permsA);
  const b = normalizeA2APermissions(normB, permsB);
  const keys: (keyof A2APermissions)[] = [
    "students",
    "institutes",
    "scholarships",
    "staff",
    "rolesAccess",
    "activity",
  ];
  for (const k of keys) {
    if (a[k].view !== b[k].view || a[k].manage !== b[k].manage) {
      return true;
    }
  }
  const sA = [...new Set(scopeA)].sort((x, y) => x - y);
  const sB = [...new Set(scopeB)].sort((x, y) => x - y);
  if (sA.length !== sB.length) return true;
  return sA.some((id, idx) => id !== sB[idx]);
}

export async function generateNextA2AStaffCode(): Promise<string> {
  const rows = await db
    .select({ staffCode: a2aStaffMembers.staffCode })
    .from(a2aStaffMembers);

  let maxSeq = 0;
  for (const r of rows) {
    if (!r.staffCode) continue;
    const match = /-STF-(\d+)$/i.exec(r.staffCode);
    if (match) {
      const val = Number.parseInt(match[1], 10);
      if (Number.isFinite(val) && val > maxSeq) maxSeq = val;
    }
  }
  return `A2A-STF-${String(maxSeq + 1).padStart(4, "0")}`;
}

const DEFAULT_A2A_DEPARTMENTS = [
  {
    code: "HQ_SCRUTINY",
    name: "HQ Scrutiny & Accreditation",
    regionOrCountryScope: "Global HQ",
  },
  {
    code: "MISSION",
    name: "Overseas Diplomatic Mission",
    regionOrCountryScope: "International Missions",
  },
  {
    code: "ZONAL",
    name: "Zonal Onboarding Office",
    regionOrCountryScope: "Regional Zones",
  },
  {
    code: "SCHEME",
    name: "Scholarship Scheme Management",
    regionOrCountryScope: "Global Programs",
  },
  {
    code: "FINANCE",
    name: "Disbursement & Finance",
    regionOrCountryScope: "Global HQ",
  },
  {
    code: "GRIEVANCE",
    name: "Grievance Redressal Cell",
    regionOrCountryScope: "Global HQ",
  },
  {
    code: "ALUMNI",
    name: "Alumni Relations",
    regionOrCountryScope: "Global Network",
  },
  {
    code: "CMS",
    name: "Portal CMS & Editorial",
    regionOrCountryScope: "Global HQ",
  },
];

export async function ensureA2ASeedData() {
  const existingDepts = await db
    .select()
    .from(a2aDepartments)
    .orderBy(asc(a2aDepartments.name));

  if (existingDepts.length === 0) {
    await db
      .insert(a2aDepartments)
      .values(DEFAULT_A2A_DEPARTMENTS)
      .onConflictDoNothing();
  }

  const existingRoles = await db
    .select()
    .from(a2aRoles)
    .orderBy(asc(a2aRoles.createdAt));

  if (existingRoles.length === 0) {
    await db
      .insert(a2aRoles)
      .values({
        name: "A2A Super-Admin",
        description: "Full access across all A2A Portal operations and departments",
        accessLevel: "SUPER_ADMIN",
        permissions: A2A_FULL_PERMISSIONS,
        scopedDepartmentIds: [],
      })
      .onConflictDoNothing();
  }
}

export interface ResolvedA2AContext {
  staff: typeof a2aStaffMembers.$inferSelect | null;
  isAuthorized: boolean;
  hasPendingInvite: boolean;
  isSuperAdmin: boolean;
  accessLevel: A2AAccessLevel;
  permissions: A2APermissions;
  scopedDepartmentIds: number[];
  mfaRequired?: boolean;
}

export async function resolveA2AContext(
  rawEmail: string,
  sessionRole?: string,
  sessionName?: string,
): Promise<ResolvedA2AContext> {
  await ensureA2ASeedData();
  const email = rawEmail.trim().toLowerCase();

  // Mandatory MFA for all A2A portal access (fails closed until TOTP is enrolled).
  const [a2aUser] = await db
    .select({
      totpEnabled: users.totpEnabled,
      totpSecretEncrypted: users.totpSecretEncrypted,
    })
    .from(users)
    .where(and(eq(users.email, email), eq(users.userCategory, "A2A_STAFF")))
    .limit(1);

  if (!a2aUser?.totpEnabled || !a2aUser?.totpSecretEncrypted) {
    return {
      staff: null,
      isAuthorized: false,
      hasPendingInvite: false,
      isSuperAdmin: false,
      accessLevel: "CUSTOM",
      permissions: A2A_NO_PERMISSIONS,
      scopedDepartmentIds: [],
      mfaRequired: true,
    };
  }

  const [existing] = await db
    .select()
    .from(a2aStaffMembers)
    .where(eq(a2aStaffMembers.email, email))
    .limit(1);

  if (existing) {
    const level: A2AAccessLevel =
      existing.isSuperAdmin || existing.accessLevel === "SUPER_ADMIN"
        ? "SUPER_ADMIN"
        : "CUSTOM";
    const scoped = Array.isArray(existing.scopedDepartmentIds)
      ? (existing.scopedDepartmentIds as unknown[]).filter(
          (id): id is number => typeof id === "number",
        )
      : [];

    return {
      staff: existing,
      isAuthorized: true,
      hasPendingInvite: false,
      isSuperAdmin: level === "SUPER_ADMIN",
      accessLevel: level,
      permissions: normalizeA2APermissions(level, existing.permissions),
      scopedDepartmentIds: level === "SUPER_ADMIN" ? [] : scoped,
    };
  }

  // Check if user has an accepted A2A invitation
  const [acceptedInvite] = await db
    .select()
    .from(a2aStaffInvitations)
    .where(
      and(
        eq(a2aStaffInvitations.invitedEmail, email),
        eq(a2aStaffInvitations.status, "ACCEPTED"),
      ),
    )
    .orderBy(desc(a2aStaffInvitations.respondedAt))
    .limit(1);

  if (acceptedInvite) {
    const level: A2AAccessLevel = "CUSTOM";
    const perms = normalizeA2APermissions(level, acceptedInvite.permissions);
    const scoped = Array.isArray(acceptedInvite.scopedDepartmentIds)
      ? (acceptedInvite.scopedDepartmentIds as unknown[]).filter(
          (id): id is number => typeof id === "number",
        )
      : [];
    const staffCode = await generateNextA2AStaffCode();

    const [created] = await db
      .insert(a2aStaffMembers)
      .values({
        staffCode,
        roleId: acceptedInvite.roleId ?? null,
        roleName: acceptedInvite.roleName ?? null,
        hasCustomAccess: acceptedInvite.hasCustomAccess ?? false,
        email,
        fullName: sessionName || null,
        designation: acceptedInvite.designation,
        accessLevel: level,
        permissions: perms,
        scopedDepartmentIds: scoped,
        isSuperAdmin: false,
      })
      .onConflictDoNothing()
      .returning();

    return {
      staff: created ?? null,
      isAuthorized: true,
      hasPendingInvite: false,
      isSuperAdmin: false,
      accessLevel: level,
      permissions: perms,
      scopedDepartmentIds: scoped,
    };
  }

  // Auto-provision primary A2A Super-Admin login strictly by canonical DB email
  // (never trust a client-supplied or session-embedded role claim).
  const isDefaultSuperAdmin = email === "superadmin@gcec.gov.in";

  if (isDefaultSuperAdmin) {
    // Only auto-provision the canonical creator when NO A2A Super-Admin exists yet,
    // so a former creator who transferred Super-Admin cannot reclaim it.
    const [existingSuperAdmin] = await db
      .select({ id: a2aStaffMembers.id })
      .from(a2aStaffMembers)
      .where(
        or(
          eq(a2aStaffMembers.accessLevel, "SUPER_ADMIN"),
          eq(a2aStaffMembers.isSuperAdmin, true),
        ),
      )
      .limit(1);

    if (!existingSuperAdmin) {
      const staffCode = await generateNextA2AStaffCode();
      const [superRole] = await db
        .select()
        .from(a2aRoles)
        .where(eq(a2aRoles.accessLevel, "SUPER_ADMIN"))
        .limit(1);

      const [created] = await db
        .insert(a2aStaffMembers)
        .values({
          staffCode,
          roleId: superRole?.id ?? null,
          roleName: superRole?.name ?? "A2A Super-Admin",
          hasCustomAccess: false,
          email,
          fullName: sessionName || "A2A Super Admin",
          designation: "A2A Headquarters Super-Admin",
          accessLevel: "SUPER_ADMIN",
          permissions: A2A_FULL_PERMISSIONS,
          scopedDepartmentIds: [],
          isSuperAdmin: true,
        })
        .onConflictDoNothing()
        .returning();

      return {
        staff: created ?? null,
        isAuthorized: true,
        hasPendingInvite: false,
        isSuperAdmin: true,
        accessLevel: "SUPER_ADMIN",
        permissions: A2A_FULL_PERMISSIONS,
        scopedDepartmentIds: [],
      };
    }
  }

  const [pendingInvite] = await db
    .select({ id: a2aStaffInvitations.id })
    .from(a2aStaffInvitations)
    .where(
      and(
        eq(a2aStaffInvitations.invitedEmail, email),
        eq(a2aStaffInvitations.status, "PENDING"),
      ),
    )
    .limit(1);

  return {
    staff: null,
    isAuthorized: false,
    hasPendingInvite: Boolean(pendingInvite),
    isSuperAdmin: false,
    accessLevel: "CUSTOM",
    permissions: A2A_NO_PERMISSIONS,
    scopedDepartmentIds: [],
  };
}

export async function recordA2AActivity(params: {
  actorEmail: string;
  actorName?: string | null;
  actorStaffCode?: string | null;
  action: string;
  entityType:
    | "STUDENT"
    | "INSTITUTE"
    | "MASTER_COURSE"
    | "SCHOLARSHIP"
    | "STAFF"
    | "INVITATION"
    | "ROLE"
    | "DEPARTMENT";
  entityLabel: string;
  departmentId?: number | null;
  details?: string | null;
}): Promise<void> {
  try {
    await db.insert(a2aActivities).values({
      actorEmail: params.actorEmail.trim().toLowerCase(),
      actorName: params.actorName ?? null,
      actorStaffCode: params.actorStaffCode ?? null,
      action: params.action,
      entityType: params.entityType,
      entityLabel: params.entityLabel,
      departmentId: params.departmentId ?? null,
      details: params.details ?? null,
    });
  } catch {
    // Non-blocking audit log
  }
}

export function canViewA2AActivity(
  ctx: Pick<
    ResolvedA2AContext,
    "isSuperAdmin" | "accessLevel" | "permissions" | "scopedDepartmentIds"
  >,
  activityDepartmentId: number | null,
): boolean {
  if (!ctx.permissions.activity.view) return false;
  if (
    ctx.isSuperAdmin ||
    ctx.accessLevel === "SUPER_ADMIN" ||
    ctx.scopedDepartmentIds.length === 0
  ) {
    return true;
  }
  if (activityDepartmentId === null) return false;
  return ctx.scopedDepartmentIds.includes(activityDepartmentId);
}
