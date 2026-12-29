"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { maskPhone } from "@/lib/data-masking";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { ActionModal, ConfirmDeleteModal } from "./ActionModal";
import {
  DataListActionsMenu,
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListPagination,
  DataListRow,
  DataListSearchInput,
  DataListStatusBadge,
} from "./DataList";

export interface A2ADepartmentItem {
  id: number;
  code: string;
  name: string;
  regionOrCountryScope: string | null;
}

export interface A2ASectionPermState {
  view: boolean;
  manage: boolean;
  showSensitive?: boolean;
}

export interface A2APermissionsMatrixState {
  students: A2ASectionPermState;
  institutes: A2ASectionPermState;
  scholarships: A2ASectionPermState;
  staff: A2ASectionPermState;
  rolesAccess: A2ASectionPermState;
  activity?: A2ASectionPermState;
  sessions?: A2ASectionPermState;
}

export interface A2ARoleRecord {
  id: number;
  name: string;
  description: string | null;
  accessLevel: "SUPER_ADMIN" | "CUSTOM";
  permissions: A2APermissionsMatrixState;
  scopedDepartmentIds: number[];
}

export interface A2AStaffMemberRecord {
  id: number;
  staffCode?: string | null;
  roleId?: number | null;
  roleName?: string | null;
  hasCustomAccess?: boolean;
  email: string;
  fullName: string | null;
  phone?: string | null;
  address?: string | null;
  designation: string;
  accessLevel: "SUPER_ADMIN" | "CUSTOM";
  permissions: A2APermissionsMatrixState;
  scopedDepartmentIds: number[];
  isSuperAdmin: boolean;
}

export interface A2AStaffInvitationRecord {
  id: number;
  roleId?: number | null;
  roleName?: string | null;
  hasCustomAccess?: boolean;
  invitedEmail: string;
  designation: string;
  accessLevel: string;
  permissions?: A2APermissionsMatrixState;
  scopedDepartmentIds?: number[];
  status: string;
}

const A2A_FULL_MATRIX: A2APermissionsMatrixState = {
  students: { view: true, manage: true },
  institutes: { view: true, manage: true },
  scholarships: { view: true, manage: true },
  staff: { view: true, manage: true },
  rolesAccess: { view: true, manage: true },
  activity: { view: true, manage: true, showSensitive: true },
  sessions: { view: true, manage: true },
};

const A2A_DEFAULT_CUSTOM_MATRIX: A2APermissionsMatrixState = {
  students: { view: true, manage: false },
  institutes: { view: true, manage: false },
  scholarships: { view: true, manage: false },
  staff: { view: false, manage: false },
  rolesAccess: { view: false, manage: false },
  activity: { view: false, manage: false, showSensitive: false },
  sessions: { view: false, manage: false },
};

const A2A_SECTION_LABELS: {
  key: keyof A2APermissionsMatrixState;
  label: string;
  desc: string;
}[] = [
  {
    key: "students",
    label: "Manage Students",
    desc: "Approve student applications and refer verified students",
  },
  {
    key: "institutes",
    label: "Manage Institutes",
    desc: "Validate institutes and manage the standardized course catalog",
  },
  {
    key: "scholarships",
    label: "Publish Scholarships",
    desc: "Create, publish, and configure scholarship schemes",
  },
  {
    key: "staff",
    label: "Manage A2A Staff",
    desc: "View A2A staff directory, invite, or remove staff",
  },
  {
    key: "rolesAccess",
    label: "Roles & Access",
    desc: "Create A2A roles and configure staff permissions",
  },
  {
    key: "activity",
    label: "Activity Log",
    desc: "View recorded A2A user activity in permitted departments",
  },
  {
    key: "sessions",
    label: "Active Sessions",
    desc: "View or revoke active A2A staff sessions in permitted departments",
  },
];

function formatA2ARoleTag(opts: {
  roleName?: string | null;
  accessLevel: string;
  isSuperAdmin?: boolean;
  hasCustomAccess?: boolean;
}): string {
  if (opts.roleName) {
    return `${opts.roleName}${opts.hasCustomAccess ? " (custom)" : ""}`;
  }
  if (opts.isSuperAdmin || opts.accessLevel === "SUPER_ADMIN") {
    return "A2A Super-Admin";
  }
  return "Custom Access";
}

function getA2APermissionPills(
  accessLevel: string,
  perms?: A2APermissionsMatrixState,
): string[] {
  if (accessLevel === "SUPER_ADMIN") return ["Full A2A Access (All Sections)"];
  if (!perms) return ["Custom Permissions"];
  const pills: string[] = [];
  for (const sec of A2A_SECTION_LABELS) {
    const p = perms[sec.key];
    if (!p) continue;
    if (sec.key === "activity") {
      if (p.showSensitive) pills.push(`${sec.label}: View + Sensitive`);
      else if (p.view) pills.push(`${sec.label}: View`);
      continue;
    }
    if (p.manage) pills.push(`${sec.label}: Manage`);
    else if (p.view) pills.push(`${sec.label}: View`);
  }
  return pills.length > 0 ? pills : ["Minimal Access"];
}

function getA2AScopeSummary(
  accessLevel: string,
  scopedIds: number[] | undefined,
  departments: A2ADepartmentItem[],
): string {
  if (
    accessLevel === "SUPER_ADMIN" ||
    !scopedIds ||
    scopedIds.length === 0
  ) {
    return "All A2A Departments";
  }
  const codes = scopedIds
    .map((id) => departments.find((d) => d.id === id)?.code)
    .filter((c): c is string => Boolean(c));
  return codes.length > 0 ? `Scoped: ${codes.join(", ")}` : "Scoped Departments";
}

function matrixDiffers(
  levelA: string,
  permsA: A2APermissionsMatrixState,
  scopeA: number[],
  levelB: string,
  permsB: A2APermissionsMatrixState,
  scopeB: number[],
): boolean {
  const nA = levelA === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM";
  const nB = levelB === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM";
  if (nA !== nB) return true;
  if (nA === "SUPER_ADMIN") return false;
  for (const sec of A2A_SECTION_LABELS) {
    if (
      (permsA[sec.key]?.view ?? false) !== (permsB[sec.key]?.view ?? false) ||
      (permsA[sec.key]?.manage ?? false) !== (permsB[sec.key]?.manage ?? false)
    ) {
      return true;
    }
  }
  if (
    Boolean(permsA.activity?.showSensitive) !==
    Boolean(permsB.activity?.showSensitive)
  ) {
    return true;
  }
  const sA = [...new Set(scopeA)].sort((x, y) => x - y);
  const sB = [...new Set(scopeB)].sort((x, y) => x - y);
  if (sA.length !== sB.length) return true;
  return sA.some((id, idx) => id !== sB[idx]);
}

function A2APermissionMatrixEditor({
  accessLevel,
  permissions,
  onPermissionsChange,
  departments,
  scopedDepartmentIds,
  onScopedDepartmentIdsChange,
}: {
  accessLevel: "SUPER_ADMIN" | "CUSTOM";
  onAccessLevelChange?: (lvl: "SUPER_ADMIN" | "CUSTOM") => void;
  permissions: A2APermissionsMatrixState;
  onPermissionsChange: (next: A2APermissionsMatrixState) => void;
  departments: A2ADepartmentItem[];
  scopedDepartmentIds: number[];
  onScopedDepartmentIdsChange: (ids: number[]) => void;
}) {
  function togglePerm(
    section: keyof A2APermissionsMatrixState,
    field: "view" | "manage" | "showSensitive",
    checked: boolean,
  ) {
    const current = permissions[section] ?? { view: false, manage: false };
    const nextSec: A2ASectionPermState =
      field === "showSensitive"
        ? {
            view: checked ? true : current.view,
            manage: current.manage,
            showSensitive: checked,
          }
        : field === "manage"
          ? { view: checked ? true : current.view, manage: checked }
          : {
              view: checked,
              manage: checked ? current.manage : false,
              ...(section === "activity"
                ? { showSensitive: checked ? current.showSensitive : false }
                : {}),
            };
    onPermissionsChange({ ...permissions, [section]: nextSec });
  }

  function toggleDept(deptId: number) {
    if (scopedDepartmentIds.includes(deptId)) {
      onScopedDepartmentIdsChange(
        scopedDepartmentIds.filter((id) => id !== deptId),
      );
    } else {
      onScopedDepartmentIdsChange([...scopedDepartmentIds, deptId]);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div>
        <label className="block text-xs font-bold text-slate-600">
          Access Level
        </label>
        <div className="mt-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700">
          <p className="font-bold">Custom / Granular Access</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Choose exact A2A section permissions &amp; department scope.{" "}
            <span className="font-semibold text-amber-700">
              A2A Super-Admin cannot be granted here — it can only be transferred from the current Super-Admin.
            </span>
          </p>
        </div>
      </div>

      {accessLevel === "CUSTOM" && (
        <>
          <div>
            <p className="text-xs font-bold text-slate-600">
              Section Permissions
            </p>
            <div className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {A2A_SECTION_LABELS.map((sec) => (
                <div
                  key={sec.key}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{sec.label}</p>
                    <p className="text-xs text-slate-500">{sec.desc}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={permissions[sec.key]?.view ?? false}
                        onChange={(e) =>
                          togglePerm(sec.key, "view", e.target.checked)
                        }
                        className="accent-brand"
                      />
                      View
                    </label>
                    {sec.key === "activity" ? (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={permissions[sec.key]?.showSensitive ?? false}
                          onChange={(e) =>
                            togglePerm(
                              sec.key,
                              "showSensitive",
                              e.target.checked,
                            )
                          }
                          className="accent-brand"
                        />
                        Show Sensitive Info
                      </label>
                    ) : (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={permissions[sec.key]?.manage ?? false}
                          onChange={(e) =>
                            togglePerm(sec.key, "manage", e.target.checked)
                          }
                          className="accent-brand"
                        />
                        Manage
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-600">
                A2A Department Scope
              </p>
              {scopedDepartmentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onScopedDepartmentIdsChange([])}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Reset to All Departments
                </button>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Leave unchecked for all A2A departments, or select specific A2A
              departments.
            </p>
            <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 text-xs">
              {departments.map((d) => (
                <label
                  key={d.id}
                  className="flex cursor-pointer items-center gap-2 text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={scopedDepartmentIds.includes(d.id)}
                    onChange={() => toggleDept(d.id)}
                    className="accent-brand"
                  />
                  <span>
                    {d.name}{" "}
                    <span className="font-mono text-xs text-slate-400">
                      ({d.code})
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function A2AStaffSection({
  departments,
  roles,
  staffMembers,
  invitations,
  canManageStaff,
  canManageRoles,
  isSuperAdmin = false,
  onReload,
  onError,
  subTab: controlledSubTab,
  onSubTabChange,
}: {
  departments: A2ADepartmentItem[];
  roles: A2ARoleRecord[];
  staffMembers: A2AStaffMemberRecord[];
  invitations: A2AStaffInvitationRecord[];
  canManageStaff: boolean;
  canManageRoles: boolean;
  isSuperAdmin?: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
  subTab?: "STAFF_INVITES" | "ROLES_ACCESS" | "DEPARTMENTS";
  onSubTabChange?: (
    tab: "STAFF_INVITES" | "ROLES_ACCESS" | "DEPARTMENTS",
  ) => void;
}) {
  const [localSubTab, setLocalSubTab] = useState<
    "STAFF_INVITES" | "ROLES_ACCESS" | "DEPARTMENTS"
  >("STAFF_INVITES");
  const [confirmTransferStaff, setConfirmTransferStaff] =
    useState<A2AStaffMemberRecord | null>(null);
  const [transferringSuperAdmin, setTransferringSuperAdmin] = useState(false);

  async function handleTransferSuperAdmin(target: A2AStaffMemberRecord) {
    setTransferringSuperAdmin(true);
    onError(null);
    try {
      const res = await fetch("/api/a2a/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TRANSFER_SUPER_ADMIN",
          targetMemberId: target.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Unable to transfer A2A Super-Admin privileges.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setConfirmTransferStaff(null);
      showSnackbar(
        `A2A Super-Admin privileges transferred to ${target.fullName || target.email}.`,
      );
      await onReload();
    } catch {
      const msg = "Network error while transferring A2A Super-Admin privileges.";
      onError(msg);
      showSnackbar(msg, "error");
    } finally {
      setTransferringSuperAdmin(false);
    }
  }
  const subTab = controlledSubTab ?? localSubTab;
  const setSubTab = (tab: "STAFF_INVITES" | "ROLES_ACCESS" | "DEPARTMENTS") => {
    setLocalSubTab(tab);
    onSubTabChange?.(tab);
  };
  const [division, setDivision] = useState<"VIEW_STAFF" | "SEND_INVITES">(
    "VIEW_STAFF",
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Staff Search & Filter
  const [staffSearch, setStaffSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");

  // Edit Staff Member Role
  const [editingStaffId, setEditingStaffId] = useState<number | null>(null);
  const [staffRoleId, setStaffRoleId] = useState<number>(0);
  const [staffExtraAccess, setStaffExtraAccess] = useState(false);
  const [staffAccessLevel, setStaffAccessLevel] = useState<
    "SUPER_ADMIN" | "CUSTOM"
  >("CUSTOM");
  const [staffPerms, setStaffPerms] = useState<A2APermissionsMatrixState>(
    A2A_DEFAULT_CUSTOM_MATRIX,
  );
  const [staffScopeIds, setStaffScopeIds] = useState<number[]>([]);
  const [confirmRemoveStaff, setConfirmRemoveStaff] =
    useState<A2AStaffMemberRecord | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  // Search & pagination state
  const debouncedStaffSearch = useDebouncedValue(staffSearch, 250);
  const [staffPage, setStaffPage] = useState(1);
  const [staffPageSize, setStaffPageSize] = useState(10);
  const [pagedStaff, setPagedStaff] =
    useState<A2AStaffMemberRecord[]>(staffMembers);
  const [staffPagination, setStaffPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, staffMembers.length),
  );

  const [inviteSearch, setInviteSearch] = useState("");
  const debouncedInviteSearch = useDebouncedValue(inviteSearch, 250);
  const [invitePage, setInvitePage] = useState(1);
  const [invitePageSize, setInvitePageSize] = useState(10);
  const [pagedInvitations, setPagedInvitations] =
    useState<A2AStaffInvitationRecord[]>(invitations);
  const [invitePagination, setInvitePagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, invitations.length),
  );

  const [roleSearch, setRoleSearch] = useState("");
  const debouncedRoleSearch = useDebouncedValue(roleSearch, 250);
  const [rolePage, setRolePage] = useState(1);
  const [rolePageSize, setRolePageSize] = useState(10);
  const [pagedRoles, setPagedRoles] = useState<A2ARoleRecord[]>(roles);
  const [rolePagination, setRolePagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, roles.length),
  );

  const [deptSearch, setDeptSearch] = useState("");
  const debouncedDeptSearch = useDebouncedValue(deptSearch, 250);
  const [deptPage, setDeptPage] = useState(1);
  const [deptPageSize, setDeptPageSize] = useState(10);
  const [pagedDepartments, setPagedDepartments] =
    useState<A2ADepartmentItem[]>(departments);
  const [deptPagination, setDeptPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, departments.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);

  // Send Invite Modal & Form
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteDesignation, setInviteDesignation] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState<number>(0);
  const [addExtraAccess, setAddExtraAccess] = useState(false);
  const [inviteAccessLevel, setInviteAccessLevel] = useState<
    "SUPER_ADMIN" | "CUSTOM"
  >("CUSTOM");
  const [invitePerms, setInvitePerms] = useState<A2APermissionsMatrixState>(
    A2A_DEFAULT_CUSTOM_MATRIX,
  );
  const [inviteScopeIds, setInviteScopeIds] = useState<number[]>([]);
  const [sendingInvite, setSendingInvite] = useState(false);

  // Edit Pending Invite
  const [editingInviteId, setEditingInviteId] = useState<number | null>(null);
  const [invRoleId, setInvRoleId] = useState<number>(0);
  const [invExtraAccess, setInvExtraAccess] = useState(false);
  const [invAccessLevel, setInvAccessLevel] = useState<
    "SUPER_ADMIN" | "CUSTOM"
  >("CUSTOM");
  const [invPerms, setInvPerms] = useState<A2APermissionsMatrixState>(
    A2A_DEFAULT_CUSTOM_MATRIX,
  );
  const [invScopeIds, setInvScopeIds] = useState<number[]>([]);

  // Roles Tab State
  const [showCreateRole, setShowCreateRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleLevel, setNewRoleLevel] = useState<"SUPER_ADMIN" | "CUSTOM">(
    "CUSTOM",
  );
  const [newRolePerms, setNewRolePerms] = useState<A2APermissionsMatrixState>(
    A2A_DEFAULT_CUSTOM_MATRIX,
  );
  const [newRoleScopeIds, setNewRoleScopeIds] = useState<number[]>([]);
  const [editingRoleId, setEditingRoleId] = useState<number | null>(null);
  const [editRoleName, setEditRoleName] = useState("");
  const [editRoleDesc, setEditRoleDesc] = useState("");
  const [editRoleLevel, setEditRoleLevel] = useState<"SUPER_ADMIN" | "CUSTOM">(
    "CUSTOM",
  );
  const [editRolePerms, setEditRolePerms] = useState<A2APermissionsMatrixState>(
    A2A_DEFAULT_CUSTOM_MATRIX,
  );
  const [editRoleScopeIds, setEditRoleScopeIds] = useState<number[]>([]);
  const [confirmDeleteRole, setConfirmDeleteRole] =
    useState<A2ARoleRecord | null>(null);
  const [deletingRole, setDeletingRole] = useState(false);

  // Departments Tab State
  const [showAddDeptModal, setShowAddDeptModal] = useState(false);
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [deptScope, setDeptScope] = useState("");
  const [editingDept, setEditingDept] = useState<A2ADepartmentItem | null>(
    null,
  );
  const [editDeptCode, setEditDeptCode] = useState("");
  const [editDeptName, setEditDeptName] = useState("");
  const [editDeptScope, setEditDeptScope] = useState("");
  const [confirmDeleteDept, setConfirmDeleteDept] =
    useState<A2ADepartmentItem | null>(null);
  const [deletingDept, setDeletingDept] = useState(false);

  const [saving, setSaving] = useState(false);

  const pendingInvites = invitations.filter((i) => i.status === "PENDING");
  const effectiveInviteRoleId =
    inviteRoleId && roles.some((r) => r.id === inviteRoleId)
      ? inviteRoleId
      : (roles[0]?.id ?? 0);
  const selectedInviteRole =
    roles.find((r) => r.id === effectiveInviteRoleId) ?? null;

  const fetchStaff = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        type: "members",
        page: String(staffPage),
        pageSize: String(staffPageSize),
      });
      if (debouncedStaffSearch.trim()) {
        params.set("q", debouncedStaffSearch.trim());
      }
      if (roleFilter !== "ALL") params.set("roleId", roleFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);

      const res = await fetch(`/api/a2a/staff?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedStaff(data.staffMembers || []);
        if (data.pagination) setStaffPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [staffPage, staffPageSize, debouncedStaffSearch, roleFilter, deptFilter]);

  const fetchInvitations = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        type: "invitations",
        page: String(invitePage),
        pageSize: String(invitePageSize),
      });
      if (debouncedInviteSearch.trim()) {
        params.set("q", debouncedInviteSearch.trim());
      }
      const res = await fetch(`/api/a2a/staff?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedInvitations(data.invitations || []);
        if (data.pagination) setInvitePagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [invitePage, invitePageSize, debouncedInviteSearch]);

  const fetchRoles = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(rolePage),
        pageSize: String(rolePageSize),
      });
      if (debouncedRoleSearch.trim()) {
        params.set("q", debouncedRoleSearch.trim());
      }
      const res = await fetch(`/api/a2a/roles?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedRoles(data.roles || []);
        if (data.pagination) setRolePagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [rolePage, rolePageSize, debouncedRoleSearch]);

  const fetchDepartments = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(deptPage),
        pageSize: String(deptPageSize),
      });
      if (debouncedDeptSearch.trim()) {
        params.set("q", debouncedDeptSearch.trim());
      }
      const res = await fetch(`/api/a2a/departments?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedDepartments(data.departments || []);
        if (data.pagination) setDeptPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [deptPage, deptPageSize, debouncedDeptSearch]);

  const refreshAllLists = useCallback(async () => {
    await Promise.all([
      fetchStaff(),
      fetchInvitations(),
      fetchRoles(),
      fetchDepartments(),
      onReload(),
    ]);
  }, [fetchStaff, fetchInvitations, fetchRoles, fetchDepartments, onReload]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchStaff();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchStaff]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchInvitations();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchInvitations]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchRoles();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchRoles]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchDepartments();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchDepartments]);

  const previewInviteCustom =
    Boolean(selectedInviteRole) &&
    addExtraAccess &&
    matrixDiffers(
      inviteAccessLevel,
      inviteAccessLevel === "SUPER_ADMIN" ? A2A_FULL_MATRIX : invitePerms,
      inviteAccessLevel === "SUPER_ADMIN" ? [] : inviteScopeIds,
      selectedInviteRole!.accessLevel,
      selectedInviteRole!.accessLevel === "SUPER_ADMIN"
        ? A2A_FULL_MATRIX
        : selectedInviteRole!.permissions || A2A_DEFAULT_CUSTOM_MATRIX,
      selectedInviteRole!.scopedDepartmentIds || [],
    );

  function startEditStaff(m: A2AStaffMemberRecord) {
    onError(null);
    setSuccessMsg(null);
    setConfirmRemoveStaff(null);
    setEditingStaffId(m.id);
    const matched =
      m.roleId && roles.some((r) => r.id === m.roleId)
        ? m.roleId
        : (roles[0]?.id ?? 0);
    setStaffRoleId(matched);
    setStaffExtraAccess(false);
    setStaffAccessLevel(
      m.accessLevel === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM",
    );
    setStaffPerms(
      m.accessLevel === "SUPER_ADMIN"
        ? A2A_FULL_MATRIX
        : m.permissions || A2A_DEFAULT_CUSTOM_MATRIX,
    );
    setStaffScopeIds(
      Array.isArray(m.scopedDepartmentIds) ? m.scopedDepartmentIds : [],
    );
  }

  async function handleSaveStaffRole(memberId: number) {
    onError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const role = roles.find((r) => r.id === staffRoleId) ?? null;
      const effectiveLevel =
        role && !staffExtraAccess ? role.accessLevel : staffAccessLevel;
      const effectivePerms =
        effectiveLevel === "SUPER_ADMIN" ? A2A_FULL_MATRIX : staffPerms;
      const effectiveScope =
        effectiveLevel === "SUPER_ADMIN" ? [] : staffScopeIds;

      const res = await fetch("/api/a2a/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId,
          roleId: role ? role.id : null,
          accessLevel: effectiveLevel,
          permissions: effectivePerms,
          scopedDepartmentIds: effectiveScope,
          hasExtraAccess: role ? staffExtraAccess : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update staff role.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingStaffId(null);
      setSuccessMsg("A2A staff role and access updated.");
      showSnackbar("A2A staff role and access updated.");
      await refreshAllLists();
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveStaff(m: A2AStaffMemberRecord) {
    onError(null);
    setSuccessMsg(null);
    setRemovingId(m.id);
    try {
      const res = await fetch(`/api/a2a/staff?memberId=${m.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to remove staff member.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setConfirmRemoveStaff(null);
      const removeMsg = `Removed ${m.fullName || m.email} from A2A staff.`;
      setSuccessMsg(removeMsg);
      showSnackbar(removeMsg);
      await refreshAllLists();
    } finally {
      setRemovingId(null);
    }
  }

  async function handleSendInvite(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    if (!effectiveInviteRoleId) {
      onError("Please create and select an A2A role first.");
      return;
    }
    setSendingInvite(true);
    try {
      const res = await fetch("/api/a2a/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitedEmail: inviteEmail,
          designation: inviteDesignation,
          roleId: effectiveInviteRoleId,
          addExtraAccess,
          accessLevel: addExtraAccess ? inviteAccessLevel : undefined,
          permissions: addExtraAccess
            ? inviteAccessLevel === "SUPER_ADMIN"
              ? A2A_FULL_MATRIX
              : invitePerms
            : undefined,
          scopedDepartmentIds: addExtraAccess
            ? inviteAccessLevel === "SUPER_ADMIN"
              ? []
              : inviteScopeIds
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to send A2A staff invite.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const inviteMsg = `A2A invitation sent to ${inviteEmail}.`;
      setSuccessMsg(inviteMsg);
      showSnackbar(inviteMsg);
      setInviteEmail("");
      setInviteDesignation("");
      setAddExtraAccess(false);
      setInviteScopeIds([]);
      setShowInviteModal(false);
      await refreshAllLists();
    } finally {
      setSendingInvite(false);
    }
  }

  function startEditInvite(inv: A2AStaffInvitationRecord) {
    onError(null);
    setSuccessMsg(null);
    setEditingInviteId(inv.id);
    const matched =
      inv.roleId && roles.some((r) => r.id === inv.roleId)
        ? inv.roleId
        : (roles[0]?.id ?? 0);
    setInvRoleId(matched);
    setInvExtraAccess(false);
    setInvAccessLevel(
      inv.accessLevel === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM",
    );
    setInvPerms(
      inv.accessLevel === "SUPER_ADMIN"
        ? A2A_FULL_MATRIX
        : inv.permissions || A2A_DEFAULT_CUSTOM_MATRIX,
    );
    setInvScopeIds(
      Array.isArray(inv.scopedDepartmentIds) ? inv.scopedDepartmentIds : [],
    );
  }

  async function handleSaveInviteRole(invitationId: number) {
    onError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const role = roles.find((r) => r.id === invRoleId) ?? null;
      const effectiveLevel =
        role && !invExtraAccess ? role.accessLevel : invAccessLevel;
      const effectivePerms =
        effectiveLevel === "SUPER_ADMIN" ? A2A_FULL_MATRIX : invPerms;
      const effectiveScope =
        effectiveLevel === "SUPER_ADMIN" ? [] : invScopeIds;

      const res = await fetch("/api/a2a/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitationId,
          roleId: role ? role.id : null,
          accessLevel: effectiveLevel,
          permissions: effectivePerms,
          scopedDepartmentIds: effectiveScope,
          hasExtraAccess: role ? invExtraAccess : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update invitation access.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingInviteId(null);
      setSuccessMsg("Pending A2A invitation updated.");
      showSnackbar("Pending A2A invitation updated.");
      await refreshAllLists();
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/a2a/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newRoleName,
          description: newRoleDesc,
          accessLevel: newRoleLevel,
          permissions:
            newRoleLevel === "SUPER_ADMIN" ? A2A_FULL_MATRIX : newRolePerms,
          scopedDepartmentIds:
            newRoleLevel === "SUPER_ADMIN" ? [] : newRoleScopeIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to create A2A role.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setNewRoleName("");
      setNewRoleDesc("");
      setNewRoleLevel("CUSTOM");
      setNewRolePerms(A2A_DEFAULT_CUSTOM_MATRIX);
      setNewRoleScopeIds([]);
      setShowCreateRole(false);
      const roleMsg = `Created A2A role "${data.role?.name || newRoleName}".`;
      setSuccessMsg(roleMsg);
      showSnackbar(roleMsg);
      await refreshAllLists();
    } finally {
      setSaving(false);
    }
  }

  function startEditRoleDef(role: A2ARoleRecord) {
    onError(null);
    setSuccessMsg(null);
    setEditingRoleId(role.id);
    setEditRoleName(role.name);
    setEditRoleDesc(role.description ?? "");
    setEditRoleLevel(
      role.accessLevel === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CUSTOM",
    );
    setEditRolePerms(
      role.accessLevel === "SUPER_ADMIN"
        ? A2A_FULL_MATRIX
        : role.permissions || A2A_DEFAULT_CUSTOM_MATRIX,
    );
    setEditRoleScopeIds(
      Array.isArray(role.scopedDepartmentIds) ? role.scopedDepartmentIds : [],
    );
  }

  async function handleSaveRoleDef(e: React.FormEvent, roleId: number) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/a2a/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleId,
          name: editRoleName,
          description: editRoleDesc,
          accessLevel: editRoleLevel,
          permissions:
            editRoleLevel === "SUPER_ADMIN" ? A2A_FULL_MATRIX : editRolePerms,
          scopedDepartmentIds:
            editRoleLevel === "SUPER_ADMIN" ? [] : editRoleScopeIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update A2A role.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingRoleId(null);
      const updatedRoleMsg = `Updated role "${data.role?.name || editRoleName}".`;
      setSuccessMsg(updatedRoleMsg);
      showSnackbar(updatedRoleMsg);
      await refreshAllLists();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRoleDef(role: A2ARoleRecord) {
    onError(null);
    setSuccessMsg(null);
    setDeletingRole(true);
    try {
      const res = await fetch(`/api/a2a/roles?roleId=${role.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete role.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      if (editingRoleId === role.id) setEditingRoleId(null);
      setConfirmDeleteRole(null);
      const deletedRoleMsg = `Deleted A2A role "${role.name}".`;
      setSuccessMsg(deletedRoleMsg);
      showSnackbar(deletedRoleMsg);
      await refreshAllLists();
    } finally {
      setDeletingRole(false);
    }
  }

  async function handleAddDepartment(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/a2a/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: deptCode,
          name: deptName,
          regionOrCountryScope: deptScope,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to create A2A department.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setDeptCode("");
      setDeptName("");
      setDeptScope("");
      setShowAddDeptModal(false);
      const deptMsg = `Added A2A department "${data.department?.name || deptName}".`;
      setSuccessMsg(deptMsg);
      showSnackbar(deptMsg);
      await refreshAllLists();
    } finally {
      setSaving(false);
    }
  }

  function startEditDept(d: A2ADepartmentItem) {
    onError(null);
    setEditingDept(d);
    setEditDeptCode(d.code);
    setEditDeptName(d.name);
    setEditDeptScope(d.regionOrCountryScope || "");
  }

  async function handleSaveDept(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDept) return;
    onError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/a2a/departments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId: editingDept.id,
          code: editDeptCode,
          name: editDeptName,
          regionOrCountryScope: editDeptScope || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update A2A department.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Updated A2A department "${data.department?.name || editDeptName}".`;
      setEditingDept(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await refreshAllLists();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDept(d: A2ADepartmentItem) {
    onError(null);
    setSuccessMsg(null);
    setDeletingDept(true);
    try {
      const res = await fetch(`/api/a2a/departments?departmentId=${d.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete A2A department.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setConfirmDeleteDept(null);
      const msg = `Deleted A2A department "${d.name}".`;
      setSuccessMsg(msg);
      showSnackbar(msg);
      await refreshAllLists();
    } finally {
      setDeletingDept(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 ui-section p-4">
        <div>
          <h3 className="text-base font-bold text-brand">
            Manage A2A Staff, Roles &amp; Departments
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure A2A departments, build granular roles, and manage A2A
            headquarters/mission staff access.
          </p>
        </div>

        <div className="ui-tabs inline-flex flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab("STAFF_INVITES")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "STAFF_INVITES"
                ? "bg-brand text-white"
                : "text-slate-600 hover:text-brand"
            }`}
          >
            Staff &amp; Invites ({staffMembers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("ROLES_ACCESS")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "ROLES_ACCESS"
                ? "bg-brand text-white"
                : "text-slate-600 hover:text-brand"
            }`}
          >
            Roles &amp; Access ({roles.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("DEPARTMENTS")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "DEPARTMENTS"
                ? "bg-brand text-white"
                : "text-slate-600 hover:text-brand"
            }`}
          >
            A2A Departments ({departments.length})
          </button>
        </div>
      </div>

      {successMsg && (
        <p className="rounded-lg bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {successMsg}
        </p>
      )}

      {/* SUBTAB 1: STAFF & INVITES (2 Divisions) */}
      {subTab === "STAFF_INVITES" && (
        <div className="ui-section p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h4 className="text-sm font-bold text-brand">
                A2A Staff Directory &amp; Invites
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Search staff by name, email, contact number, or Staff ID, or
                invite new A2A staff with an attached role.
              </p>
            </div>
            <div className="ui-tabs inline-flex flex-wrap">
              <button
                type="button"
                onClick={() => setDivision("VIEW_STAFF")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  division === "VIEW_STAFF"
                    ? "bg-brand text-white"
                    : "text-slate-600 hover:text-brand"
                }`}
              >
                Staff ({staffMembers.length})
              </button>
              <button
                type="button"
                onClick={() => setDivision("SEND_INVITES")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  division === "SEND_INVITES"
                    ? "bg-brand text-white"
                    : "text-slate-600 hover:text-brand"
                }`}
              >
                Send Invites ({pendingInvites.length} pending)
              </button>
            </div>
          </div>

          {division === "VIEW_STAFF" && (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="grid gap-2.5 md:grid-cols-4">
                  <div className="md:col-span-2">
                    <label htmlFor="field-aastaffsection-1256" className="mb-1 block text-xs font-bold text-slate-500">
                      Search A2A Staff
                    </label>
                    <input id="field-aastaffsection-1256"
                      type="search"
                      value={staffSearch}
                      onChange={(e) => {
                        setStaffSearch(e.target.value);
                        setStaffPage(1);
                      }}
                      placeholder="Search by name, email, contact number, or Staff ID..."
                      className="w-full rounded-lg border border-blue-300/90 bg-blue-50/40 px-3 py-2 text-xs font-medium text-slate-900 shadow-2xs transition-colors placeholder:text-slate-500 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="field-aastaffsection-1271" className="mb-1 block text-xs font-bold text-slate-500">
                      Department
                    </label>
                    <select id="field-aastaffsection-1271"
                      value={deptFilter}
                      onChange={(e) => {
                        setDeptFilter(e.target.value);
                        setStaffPage(1);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="ALL">All Departments</option>
                      <option value="ALL_DEPTS">HQ / All Departments</option>
                      {departments.map((d) => (
                        <option key={d.id} value={`DEPT:${d.id}`}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="field-aastaffsection-1292" className="mb-1 block text-xs font-bold text-slate-500">
                      Role
                    </label>
                    <select id="field-aastaffsection-1292"
                      value={roleFilter}
                      onChange={(e) => {
                        setRoleFilter(e.target.value);
                        setStaffPage(1);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="ALL">All Roles</option>
                      <option value="SUPER_ADMIN">A2A Super-Admin</option>
                      {roles.map((r) => (
                        <option key={r.id} value={`ROLE:${r.id}`}>
                          {r.name}
                        </option>
                      ))}
                      <option value="UNASSIGNED">Custom / Unassigned</option>
                    </select>
                  </div>
                </div>
              </div>

              <DataListContainer minWidthClass="min-w-[820px]">
                <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(190px,1.7fr)_130px_190px]">
                  <DataListHeaderCell label="Staff Member" sortable />
                  <DataListHeaderCell label="Designation" sortable />
                  <DataListHeaderCell label="Role & Scope" sortable />
                  <DataListHeaderCell label="Status" sortable />
                  <DataListHeaderCell label="Actions" alignRight />
                </DataListHeader>

                {pagedStaff.length === 0 ? (
                  <DataListEmpty message="No A2A staff match your filters." />
                ) : (
                  <DataListBody>
                    {pagedStaff.map((m) => {
                      const isEditing = editingStaffId === m.id;
                      const roleTag = formatA2ARoleTag({
                        roleName: m.roleName,
                        accessLevel: m.accessLevel,
                        isSuperAdmin: m.isSuperAdmin,
                        hasCustomAccess: m.hasCustomAccess,
                      });
                      const pills = getA2APermissionPills(
                        m.accessLevel,
                        m.permissions,
                      );
                      const scopeLabel = getA2AScopeSummary(
                        m.accessLevel,
                        m.scopedDepartmentIds,
                        departments,
                      );
                      const selectedRole =
                        roles.find((r) => r.id === staffRoleId) ?? null;

                      return (
                        <DataListRow
                          key={m.id}
                          columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(190px,1.7fr)_130px_190px]"
                          expandedContent={
                            isEditing ? (
                              <div className="space-y-4">
                                {roles.length > 0 && (
                                  <div>
                                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                                      Role
                                    </label>
                                    <select aria-label="Role"
                                      value={staffRoleId}
                                      onChange={(e) => {
                                        const nextId = Number(e.target.value);
                                        setStaffRoleId(nextId);
                                        const nextRole = roles.find(
                                          (r) => r.id === nextId,
                                        );
                                        if (nextRole && !staffExtraAccess) {
                                          setStaffAccessLevel(
                                            nextRole.accessLevel,
                                          );
                                          setStaffPerms(
                                            nextRole.accessLevel ===
                                              "SUPER_ADMIN"
                                              ? A2A_FULL_MATRIX
                                              : nextRole.permissions ||
                                                  A2A_DEFAULT_CUSTOM_MATRIX,
                                          );
                                          setStaffScopeIds(
                                            nextRole.scopedDepartmentIds || [],
                                          );
                                        }
                                      }}
                                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:max-w-sm dark:border-slate-700 dark:bg-slate-900"
                                    >
                                      {roles.map((r) => (
                                        <option key={r.id} value={r.id}>
                                          {r.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                {selectedRole && (
                                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
                                    <input
                                      type="checkbox"
                                      checked={staffExtraAccess}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        setStaffExtraAccess(checked);
                                        setStaffAccessLevel(
                                          selectedRole.accessLevel,
                                        );
                                        setStaffPerms(
                                          selectedRole.accessLevel ===
                                            "SUPER_ADMIN"
                                            ? A2A_FULL_MATRIX
                                            : selectedRole.permissions ||
                                                A2A_DEFAULT_CUSTOM_MATRIX,
                                        );
                                        setStaffScopeIds(
                                          selectedRole.scopedDepartmentIds ||
                                            [],
                                        );
                                      }}
                                      className="accent-brand"
                                    />
                                    <span>
                                      Add extra access on top of this role
                                      (shows <code>(custom)</code>)
                                    </span>
                                  </label>
                                )}

                                {(staffExtraAccess || !selectedRole) && (
                                  <A2APermissionMatrixEditor
                                    accessLevel={staffAccessLevel}
                                    onAccessLevelChange={setStaffAccessLevel}
                                    permissions={staffPerms}
                                    onPermissionsChange={setStaffPerms}
                                    departments={departments}
                                    scopedDepartmentIds={staffScopeIds}
                                    onScopedDepartmentIdsChange={
                                      setStaffScopeIds
                                    }
                                  />
                                )}

                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleSaveStaffRole(m.id)}
                                  className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                                >
                                  {saving ? "Saving..." : "Save Staff Role"}
                                </button>
                              </div>
                            ) : undefined
                          }
                        >
                          <DataListCell
                            primary={m.fullName || m.email}
                            secondary={`${m.staffCode ? `${m.staffCode} · ` : ""}${m.email}`}
                          />
                          <DataListCell
                            primary={m.designation}
                            secondary={
                              m.phone ? maskPhone(m.phone) : m.address || "HQ Staff"
                            }
                          />
                          <DataListCell
                            primary={roleTag}
                            secondary={`${pills.slice(0, 2).join(", ")}${pills.length > 2 ? ` +${pills.length - 2}` : ""} · ${scopeLabel}`}
                          />
                          <div>
                            <DataListStatusBadge
                              tone={
                                m.isSuperAdmin || m.accessLevel === "SUPER_ADMIN"
                                  ? "info"
                                  : m.hasCustomAccess
                                    ? "warning"
                                    : "success"
                              }
                              label={
                                m.isSuperAdmin || m.accessLevel === "SUPER_ADMIN"
                                  ? "Super-Admin"
                                  : m.hasCustomAccess
                                    ? "Custom"
                                    : "Active"
                              }
                            />
                          </div>
                          <DataListActionsMenu
                            items={
                              canManageRoles || canManageStaff || isSuperAdmin
                                ? [
                                    {
                                      label: isEditing ? "Cancel" : "Access",
                                      hidden:
                                        (!canManageRoles && !canManageStaff) ||
                                        Boolean(m.isSuperAdmin) ||
                                        m.accessLevel === "SUPER_ADMIN",
                                      onClick: () =>
                                        isEditing
                                          ? setEditingStaffId(null)
                                          : startEditStaff(m),
                                    },
                                    {
                                      label: "Transfer Super-Admin",
                                      hidden:
                                        !isSuperAdmin ||
                                        Boolean(m.isSuperAdmin) ||
                                        m.accessLevel === "SUPER_ADMIN",
                                      disabled: transferringSuperAdmin,
                                      onClick: () => setConfirmTransferStaff(m),
                                    },
                                    {
                                      label: "Remove",
                                      tone: "danger",
                                      disabled: removingId === m.id,
                                      hidden:
                                        (!canManageRoles && !canManageStaff) ||
                                        Boolean(m.isSuperAdmin) ||
                                        m.accessLevel === "SUPER_ADMIN",
                                      onClick: () => setConfirmRemoveStaff(m),
                                    },
                                  ]
                                : []
                            }
                          />
                        </DataListRow>
                      );
                    })}
                  </DataListBody>
                )}
              </DataListContainer>

              <DataListPagination
                pagination={staffPagination}
                onPageChange={setStaffPage}
                onPageSizeChange={(size) => {
                  setStaffPageSize(size);
                  setStaffPage(1);
                }}
                loading={fetchingPage}
              />
            </div>
          )}

          {division === "SEND_INVITES" && (
            <div className="mt-5 space-y-5">
              <div className="ui-head flex flex-wrap items-center gap-3">
                <p className="text-xs font-bold text-slate-400">
                  Sent A2A Invitations ({invitePagination.total})
                </p>
                <div className="ui-actions">
                  <DataListSearchInput
                    value={inviteSearch}
                    onChange={(next) => {
                      setInviteSearch(next);
                      setInvitePage(1);
                    }}
                    placeholder="Search invitations..."
                  />
                  {canManageStaff && (
                    <button
                      type="button"
                      onClick={() => {
                        onError(null);
                        setShowInviteModal(true);
                      }}
                      className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      + Send A2A Invite
                    </button>
                  )}
                </div>
              </div>

              <DataListContainer minWidthClass="min-w-[740px]">
                <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(150px,1.3fr)_120px_170px]">
                  <DataListHeaderCell label="Invited User" sortable />
                  <DataListHeaderCell label="Designation" sortable />
                  <DataListHeaderCell label="Assigned Role" sortable />
                  <DataListHeaderCell label="Status" sortable />
                  <DataListHeaderCell label="Actions" alignRight />
                </DataListHeader>

                {pagedInvitations.length === 0 ? (
                  <DataListEmpty
                    message={
                      !debouncedInviteSearch.trim()
                        ? "No A2A invitations sent yet."
                        : "No invitations match your search."
                    }
                  />
                ) : (
                  <DataListBody>
                    {pagedInvitations.map((inv) => {
                      const isEditing = editingInviteId === inv.id;
                      const roleTag = formatA2ARoleTag({
                        roleName: inv.roleName,
                        accessLevel: inv.accessLevel,
                        hasCustomAccess: inv.hasCustomAccess,
                      });
                      const selectedInvRole =
                        roles.find((r) => r.id === invRoleId) ?? null;

                      return (
                        <DataListRow
                          key={inv.id}
                          columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(150px,1.3fr)_120px_170px]"
                          expandedContent={
                            isEditing ? (
                              <div className="space-y-3">
                                <select aria-label="Role to attach"
                                  value={invRoleId}
                                  onChange={(e) =>
                                    setInvRoleId(Number(e.target.value))
                                  }
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:max-w-sm dark:border-slate-700 dark:bg-slate-900"
                                >
                                  {roles.map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.name}
                                    </option>
                                  ))}
                                </select>

                                {selectedInvRole && (
                                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
                                    <input
                                      type="checkbox"
                                      checked={invExtraAccess}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        setInvExtraAccess(checked);
                                        setInvAccessLevel(
                                          selectedInvRole.accessLevel,
                                        );
                                        setInvPerms(
                                          selectedInvRole.accessLevel ===
                                            "SUPER_ADMIN"
                                            ? A2A_FULL_MATRIX
                                            : selectedInvRole.permissions ||
                                                A2A_DEFAULT_CUSTOM_MATRIX,
                                        );
                                        setInvScopeIds(
                                          selectedInvRole.scopedDepartmentIds ||
                                            [],
                                        );
                                      }}
                                      className="accent-brand"
                                    />
                                    <span>
                                      Add extra access on top of this role
                                      (shows <code>(custom)</code>)
                                    </span>
                                  </label>
                                )}

                                {(invExtraAccess || !selectedInvRole) && (
                                  <A2APermissionMatrixEditor
                                    accessLevel={invAccessLevel}
                                    onAccessLevelChange={setInvAccessLevel}
                                    permissions={invPerms}
                                    onPermissionsChange={setInvPerms}
                                    departments={departments}
                                    scopedDepartmentIds={invScopeIds}
                                    onScopedDepartmentIdsChange={setInvScopeIds}
                                  />
                                )}

                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleSaveInviteRole(inv.id)}
                                  className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white dark:bg-blue-600"
                                >
                                  {saving ? "Saving..." : "Save Invite Access"}
                                </button>
                              </div>
                            ) : undefined
                          }
                        >
                          <DataListCell
                            primary={inv.invitedEmail}
                            secondary="A2A Invitation"
                          />
                          <DataListCell primary={inv.designation} />
                          <DataListCell
                            primary={roleTag}
                            secondary={
                              inv.hasCustomAccess
                                ? "Custom access"
                                : "Standard role"
                            }
                          />
                          <div>
                            <DataListStatusBadge
                              tone={
                                inv.status === "ACCEPTED"
                                  ? "success"
                                  : inv.status === "REJECTED" ||
                                      inv.status === "REMOVED"
                                    ? "danger"
                                    : "warning"
                              }
                              label={inv.status}
                            />
                          </div>
                          <DataListActionsMenu
                            emptyLabel="—"
                            items={
                              inv.status === "PENDING" &&
                              (canManageRoles || canManageStaff)
                                ? [
                                    {
                                      label: isEditing ? "Cancel" : "Configure",
                                      onClick: () =>
                                        isEditing
                                          ? setEditingInviteId(null)
                                          : startEditInvite(inv),
                                    },
                                  ]
                                : []
                            }
                          />
                        </DataListRow>
                      );
                    })}
                  </DataListBody>
                )}
              </DataListContainer>

              <DataListPagination
                pagination={invitePagination}
                onPageChange={setInvitePage}
                onPageSizeChange={(size) => {
                  setInvitePageSize(size);
                  setInvitePage(1);
                }}
                loading={fetchingPage}
              />
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: ROLES & ACCESS */}
      {subTab === "ROLES_ACCESS" && (
        <div className="ui-section p-6">
          <div className="ui-head flex flex-wrap items-center gap-3">
            <div>
              <h4 className="text-base font-bold text-brand dark:text-slate-100">
                A2A Roles &amp; Access Definitions ({rolePagination.total})
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Create configurable roles for A2A Portal operations and assign
                them to staff.
              </p>
            </div>
            <div className="ui-actions">
              <DataListSearchInput
                value={roleSearch}
                onChange={(next) => {
                  setRoleSearch(next);
                  setRolePage(1);
                }}
                placeholder="Search A2A roles..."
              />
              {canManageRoles && (
                <button
                  type="button"
                  onClick={() => {
                    onError(null);
                    setShowCreateRole(true);
                  }}
                  className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  + Create A2A Role
                </button>
              )}
            </div>
          </div>

          <div className="mt-5">
            <DataListContainer minWidthClass="min-w-[780px]">
              <DataListHeader columnsClass="grid-cols-[minmax(190px,1.8fr)_150px_minmax(200px,1.8fr)_110px_170px]">
                <DataListHeaderCell label="Role" sortable />
                <DataListHeaderCell label="Access Level" sortable />
                <DataListHeaderCell label="Permissions & Scope" />
                <DataListHeaderCell label="Status" sortable />
                <DataListHeaderCell label="Actions" alignRight />
              </DataListHeader>

              {pagedRoles.length === 0 ? (
                <DataListEmpty
                  message={
                    !debouncedRoleSearch.trim()
                      ? "No A2A roles defined yet."
                      : "No roles match your search."
                  }
                />
              ) : (
                <DataListBody>
                  {pagedRoles.map((role) => {
                    const isEditing = editingRoleId === role.id;
                    const pills = getA2APermissionPills(
                      role.accessLevel,
                      role.permissions,
                    );
                    const scopeLabel = getA2AScopeSummary(
                      role.accessLevel,
                      role.scopedDepartmentIds,
                      departments,
                    );
                    return (
                      <DataListRow
                        key={role.id}
                        columnsClass="grid-cols-[minmax(190px,1.8fr)_150px_minmax(200px,1.8fr)_110px_170px]"
                        expandedContent={
                          isEditing ? (
                            <form
                              onSubmit={(e) => handleSaveRoleDef(e, role.id)}
                              className="space-y-4"
                            >
                              <div className="grid gap-3 sm:grid-cols-2">
                                <input aria-label="Role name"
                                  type="text"
                                  required
                                  value={editRoleName}
                                  onChange={(e) =>
                                    setEditRoleName(e.target.value)
                                  }
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                />
                                <input aria-label="Role description"
                                  type="text"
                                  value={editRoleDesc}
                                  onChange={(e) =>
                                    setEditRoleDesc(e.target.value)
                                  }
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                />
                              </div>

                              <A2APermissionMatrixEditor
                                accessLevel={editRoleLevel}
                                onAccessLevelChange={setEditRoleLevel}
                                permissions={editRolePerms}
                                onPermissionsChange={setEditRolePerms}
                                departments={departments}
                                scopedDepartmentIds={editRoleScopeIds}
                                onScopedDepartmentIdsChange={
                                  setEditRoleScopeIds
                                }
                              />

                              <button
                                type="submit"
                                disabled={saving}
                                className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white dark:bg-blue-600"
                              >
                                {saving
                                  ? "Saving..."
                                  : "Save Role Configuration"}
                              </button>
                            </form>
                          ) : undefined
                        }
                      >
                        <DataListCell
                          primary={role.name}
                          secondary={role.description || "A2A Portal Role"}
                        />
                        <DataListCell
                          primary={
                            role.accessLevel === "SUPER_ADMIN"
                              ? "Super-Admin"
                              : "Custom Granular"
                          }
                          secondary={scopeLabel}
                        />
                        <DataListCell
                          primary={`${pills.length} permission${pills.length === 1 ? "" : "s"}`}
                          secondary={pills.slice(0, 3).join(", ")}
                        />
                        <div>
                          <DataListStatusBadge tone="success" label="Active" />
                        </div>
                        <DataListActionsMenu
                          items={
                            canManageRoles
                              ? [
                                  {
                                    label: isEditing ? "Cancel" : "Configure",
                                    hidden: role.accessLevel === "SUPER_ADMIN",
                                    onClick: () =>
                                      isEditing
                                        ? setEditingRoleId(null)
                                        : startEditRoleDef(role),
                                  },
                                  {
                                    label: "Delete",
                                    tone: "danger",
                                    hidden: role.accessLevel === "SUPER_ADMIN",
                                    onClick: () => setConfirmDeleteRole(role),
                                  },
                                ]
                              : []
                          }
                        />
                      </DataListRow>
                    );
                  })}
                </DataListBody>
              )}
            </DataListContainer>

            <DataListPagination
              pagination={rolePagination}
              onPageChange={setRolePage}
              onPageSizeChange={(size) => {
                setRolePageSize(size);
                setRolePage(1);
              }}
              loading={fetchingPage}
            />
          </div>
        </div>
      )}

      {/* SUBTAB 3: A2A DEPARTMENTS */}
      {subTab === "DEPARTMENTS" && (
        <div className="ui-section p-6">
          <div className="ui-head flex flex-wrap items-center gap-3">
            <div>
              <h4 className="text-base font-bold text-brand dark:text-slate-100">
                A2A Departments ({deptPagination.total})
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Departments used for scoping A2A staff permissions and activity
                logs.
              </p>
            </div>
            <div className="ui-actions">
              <DataListSearchInput
                value={deptSearch}
                onChange={(next) => {
                  setDeptSearch(next);
                  setDeptPage(1);
                }}
                placeholder="Search departments..."
              />
              {canManageStaff && (
                <button
                  type="button"
                  onClick={() => {
                    onError(null);
                    setShowAddDeptModal(true);
                  }}
                  className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  + Add Department
                </button>
              )}
            </div>
          </div>

          <div className="mt-5">
            <DataListContainer minWidthClass="min-w-[640px]">
              <DataListHeader columnsClass="grid-cols-[minmax(220px,2fr)_minmax(180px,1.5fr)_110px_170px]">
                <DataListHeaderCell label="Department" sortable />
                <DataListHeaderCell label="Region / Scope" sortable />
                <DataListHeaderCell label="Status" sortable />
                <DataListHeaderCell label="Actions" alignRight />
              </DataListHeader>

              {pagedDepartments.length === 0 ? (
                <DataListEmpty
                  message={
                    !debouncedDeptSearch.trim()
                      ? "No A2A departments added yet."
                      : "No departments match your search."
                  }
                />
              ) : (
                <DataListBody>
                  {pagedDepartments.map((d) => (
                    <DataListRow
                      key={d.id}
                      columnsClass="grid-cols-[minmax(220px,2fr)_minmax(180px,1.5fr)_110px_170px]"
                    >
                      <DataListCell
                        primary={d.name}
                        secondary={`Code: ${d.code}`}
                      />
                      <DataListCell
                        primary={d.regionOrCountryScope || "Global / HQ"}
                        secondary="Permission scope"
                      />
                      <div>
                        <DataListStatusBadge tone="success" label="Active" />
                      </div>
                      <DataListActionsMenu
                        items={
                          canManageStaff
                            ? [
                                {
                                  label: "Configure",
                                  onClick: () => startEditDept(d),
                                },
                                {
                                  label: "Delete",
                                  tone: "danger",
                                  onClick: () => setConfirmDeleteDept(d),
                                },
                              ]
                            : []
                        }
                      />
                    </DataListRow>
                  ))}
                </DataListBody>
              )}
            </DataListContainer>

            <DataListPagination
              pagination={deptPagination}
              onPageChange={setDeptPage}
              onPageSizeChange={(size) => {
                setDeptPageSize(size);
                setDeptPage(1);
              }}
              loading={fetchingPage}
            />
          </div>
        </div>
      )}

      {/* Send A2A Staff Invite Modal */}
      <ActionModal
        open={showInviteModal && canManageStaff}
        title="Send A2A Staff Invite"
        subtitle="Invite a staff member by email and attach an A2A role."
        maxWidthClass="max-w-2xl"
        onClose={() => setShowInviteModal(false)}
      >
        <form onSubmit={handleSendInvite} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="field-aastaffsection-2046" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Staff Email
              </label>
              <input id="field-aastaffsection-2046"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="officer@gcec.gov.in"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="field-aastaffsection-2059" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Designation
              </label>
              <input id="field-aastaffsection-2059"
                type="text"
                required
                value={inviteDesignation}
                onChange={(e) => setInviteDesignation(e.target.value)}
                placeholder="e.g. HQ Scrutiny Officer, Zonal Lead"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Attach A2A Role (Required)
              </label>
              {selectedInviteRole && (
                <span
                  className={`rounded-sm px-2.5 py-0.5 text-xs font-bold uppercase ${
                    previewInviteCustom
                      ? "border border-amber-300 bg-amber-100 text-amber-900"
                      : "bg-blue-100 text-blue-900"
                  }`}
                >
                  Role Tag Preview: {selectedInviteRole.name}
                  {previewInviteCustom ? " (custom)" : ""}
                </span>
              )}
            </div>
            <select aria-label="Role to attach"
              required
              value={effectiveInviteRoleId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setInviteRoleId(nextId);
                const r = roles.find((item) => item.id === nextId);
                if (r) {
                  setInviteAccessLevel(r.accessLevel);
                  setInvitePerms(
                    r.accessLevel === "SUPER_ADMIN"
                      ? A2A_FULL_MATRIX
                      : r.permissions || A2A_DEFAULT_CUSTOM_MATRIX,
                  );
                  setInviteScopeIds(r.scopedDepartmentIds || []);
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
            <input
              type="checkbox"
              checked={addExtraAccess}
              onChange={(e) => {
                const checked = e.target.checked;
                setAddExtraAccess(checked);
                if (checked && selectedInviteRole) {
                  setInviteAccessLevel(selectedInviteRole.accessLevel);
                  setInvitePerms(
                    selectedInviteRole.accessLevel === "SUPER_ADMIN"
                      ? A2A_FULL_MATRIX
                      : selectedInviteRole.permissions ||
                          A2A_DEFAULT_CUSTOM_MATRIX,
                  );
                  setInviteScopeIds(
                    selectedInviteRole.scopedDepartmentIds || [],
                  );
                }
              }}
              className="accent-brand"
            />
            <span>
              Add extra access on top of this role (shows{" "}
              <code>(custom)</code>)
            </span>
          </label>

          {addExtraAccess && (
            <A2APermissionMatrixEditor
              accessLevel={inviteAccessLevel}
              onAccessLevelChange={setInviteAccessLevel}
              permissions={invitePerms}
              onPermissionsChange={setInvitePerms}
              departments={departments}
              scopedDepartmentIds={inviteScopeIds}
              onScopedDepartmentIdsChange={setInviteScopeIds}
            />
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowInviteModal(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendingInvite}
              className="rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {sendingInvite ? "Sending..." : "Send A2A Staff Invite"}
            </button>
          </div>
        </form>
      </ActionModal>

      {/* Create A2A Role Modal */}
      <ActionModal
        open={showCreateRole && canManageRoles}
        title="Create A2A Role"
        subtitle="Define granular module permissions and department scoping for A2A staff."
        maxWidthClass="max-w-3xl"
        onClose={() => setShowCreateRole(false)}
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <input aria-label="Role name"
              type="text"
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="Role Name (e.g. Student Scrutiny Officer)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input aria-label="Description (optional)"
              type="text"
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Description (optional)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <A2APermissionMatrixEditor
            accessLevel={newRoleLevel}
            onAccessLevelChange={setNewRoleLevel}
            permissions={newRolePerms}
            onPermissionsChange={setNewRolePerms}
            departments={departments}
            scopedDepartmentIds={newRoleScopeIds}
            onScopedDepartmentIdsChange={setNewRoleScopeIds}
          />

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowCreateRole(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white dark:bg-blue-600"
            >
              {saving ? "Creating..." : "Create A2A Role"}
            </button>
          </div>
        </form>
      </ActionModal>

      {/* Add A2A Department Modal */}
      <ActionModal
        open={showAddDeptModal && canManageStaff}
        title="Add A2A Department"
        subtitle="Create a regional or functional department for A2A scoping."
        maxWidthClass="max-w-md"
        onClose={() => setShowAddDeptModal(false)}
      >
        <form onSubmit={handleAddDepartment} className="space-y-4">
          <div>
            <label htmlFor="field-aastaffsection-2243" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Department Code
            </label>
            <input id="field-aastaffsection-2243"
              type="text"
              required
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
              placeholder="Code (e.g. SCHEME_EU)"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label htmlFor="field-aastaffsection-2256" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Department Name
            </label>
            <input id="field-aastaffsection-2256"
              type="text"
              required
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="Department Name"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label htmlFor="field-aastaffsection-2269" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Region / Scope (Optional)
            </label>
            <input id="field-aastaffsection-2269"
              type="text"
              value={deptScope}
              onChange={(e) => setDeptScope(e.target.value)}
              placeholder="Region / Scope (optional)"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAddDeptModal(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600"
            >
              {saving ? "Adding..." : "Add Department"}
            </button>
          </div>
        </form>
      </ActionModal>

      {/* Configure A2A Department Modal */}
      <ActionModal
        open={editingDept !== null && canManageStaff}
        title="Configure A2A Department"
        maxWidthClass="max-w-md"
        onClose={() => setEditingDept(null)}
      >
        <form onSubmit={handleSaveDept} className="space-y-4">
          <div>
            <label htmlFor="field-aastaffsection-2308" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Department Code
            </label>
            <input id="field-aastaffsection-2308"
              type="text"
              required
              value={editDeptCode}
              onChange={(e) => setEditDeptCode(e.target.value.toUpperCase())}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label htmlFor="field-aastaffsection-2320" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Department Name
            </label>
            <input id="field-aastaffsection-2320"
              type="text"
              required
              value={editDeptName}
              onChange={(e) => setEditDeptName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label htmlFor="field-aastaffsection-2332" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Region / Scope
            </label>
            <input id="field-aastaffsection-2332"
              type="text"
              value={editDeptScope}
              onChange={(e) => setEditDeptScope(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditingDept(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </ActionModal>

      <ConfirmDeleteModal
        open={confirmRemoveStaff !== null}
        title="Remove A2A Staff Member"
        itemName={
          confirmRemoveStaff
            ? `${confirmRemoveStaff.fullName || confirmRemoveStaff.email} (${confirmRemoveStaff.email})`
            : ""
        }
        warningMessage="Removing this staff member revokes their access to the A2A Portal immediately."
        busy={removingId !== null}
        confirmLabel="Remove Staff"
        onCancel={() => setConfirmRemoveStaff(null)}
        onConfirm={() => {
          if (confirmRemoveStaff) void handleRemoveStaff(confirmRemoveStaff);
        }}
      />

      <ConfirmDeleteModal
        open={confirmDeleteRole !== null}
        title="Delete A2A Role"
        itemName={confirmDeleteRole?.name || ""}
        warningMessage="Deleting this role removes it from the role catalog and clears its default role assignment."
        busy={deletingRole}
        onCancel={() => setConfirmDeleteRole(null)}
        onConfirm={() => {
          if (confirmDeleteRole) void handleDeleteRoleDef(confirmDeleteRole);
        }}
      />

      <ConfirmDeleteModal
        open={confirmDeleteDept !== null}
        title="Delete A2A Department"
        itemName={
          confirmDeleteDept
            ? `${confirmDeleteDept.name} (${confirmDeleteDept.code})`
            : ""
        }
        warningMessage="Deleting this A2A department removes it from permission scopes and filters."
        busy={deletingDept}
        onCancel={() => setConfirmDeleteDept(null)}
        onConfirm={() => {
          if (confirmDeleteDept) void handleDeleteDept(confirmDeleteDept);
        }}
      />

      <ActionModal
        open={confirmTransferStaff !== null}
        title="Transfer A2A Super-Admin"
        subtitle="A2A Super-Admin privileges are exclusive to a single user and can only be transferred."
        maxWidthClass="max-w-lg"
        onClose={() => {
          if (!transferringSuperAdmin) setConfirmTransferStaff(null);
        }}
      >
        {confirmTransferStaff && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              You are about to transfer exclusive{" "}
              <strong>A2A Super-Admin</strong> privileges to{" "}
              <strong>
                {confirmTransferStaff.fullName || confirmTransferStaff.email}
              </strong>{" "}
              ({confirmTransferStaff.email}). Your account will automatically be
              changed to <strong>Senior A2A Officer</strong> (non-Super-Admin).
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={transferringSuperAdmin}
                onClick={() => setConfirmTransferStaff(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={transferringSuperAdmin}
                onClick={() => void handleTransferSuperAdmin(confirmTransferStaff)}
                className="rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {transferringSuperAdmin
                  ? "Transferring..."
                  : "Confirm Transfer"}
              </button>
            </div>
          </div>
        )}
      </ActionModal>
    </div>
  );
}
