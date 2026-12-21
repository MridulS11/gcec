"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { ActionModal, ConfirmDeleteModal } from "./ActionModal";
import {
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListPagination,
  DataListRow,
  DataListSearchInput,
  DataListShell,
  DataListStatusBadge,
} from "./DataList";
import {
  PermissionMatrixEditor,
  type AccessLevelChoice,
  type DeptScopeItem,
  type PermissionsMatrixState,
} from "./PermissionMatrixEditor";

export interface RoleRecord {
  id: number;
  instituteId: number;
  name: string;
  description: string | null;
  accessLevel: "VC_REGISTRAR" | "CUSTOM";
  permissions: PermissionsMatrixState;
  scopedDepartmentIds: number[];
}

export interface MemberRecord {
  id: number;
  memberCode?: string | null;
  roleId?: number | null;
  roleName?: string | null;
  hasCustomAccess?: boolean;
  email: string;
  fullName: string | null;
  phone?: string | null;
  address?: string | null;
  photoUrl?: string | null;
  designation: string;
  accessLevel: "SUPER_ADMIN" | "VC_REGISTRAR" | "CUSTOM";
  permissions: PermissionsMatrixState;
  scopedDepartmentIds: number[];
  isCreator: boolean;
}

export interface InvitationRecord {
  id: number;
  roleId?: number | null;
  roleName?: string | null;
  hasCustomAccess?: boolean;
  invitedEmail: string;
  designation: string;
  accessLevel: string;
  permissions?: PermissionsMatrixState;
  scopedDepartmentIds?: number[];
  status: string;
}

export const FULL_PERMS_MATRIX: PermissionsMatrixState = {
  departments: { view: true, manage: true },
  courses: { view: true, manage: true },
  members: { view: true, manage: true },
  referredStudents: { view: true, manage: true },
  rolesAccess: { view: true, manage: true },
  activity: { view: true, manage: true },
};

export const DEFAULT_CUSTOM_PERMS_MATRIX: PermissionsMatrixState = {
  departments: { view: true, manage: false },
  courses: { view: true, manage: false },
  members: { view: false, manage: false },
  referredStudents: { view: true, manage: false },
  rolesAccess: { view: false, manage: false },
  activity: { view: false, manage: false },
};

export function formatMemberRoleTag(opts: {
  roleName?: string | null;
  accessLevel: string;
  isCreator?: boolean;
  hasCustomAccess?: boolean;
}): string {
  if (opts.roleName) {
    return `${opts.roleName}${opts.hasCustomAccess ? " (custom)" : ""}`;
  }
  if (opts.isCreator || opts.accessLevel === "SUPER_ADMIN") {
    return "Institute Super-Admin";
  }
  if (opts.accessLevel === "VC_REGISTRAR") {
    return "VC / Registrar";
  }
  return "Custom Access";
}

export function getPermissionPills(
  accessLevel: string,
  perms?: PermissionsMatrixState,
): string[] {
  if (accessLevel === "SUPER_ADMIN" || accessLevel === "VC_REGISTRAR") {
    return ["Full Access (All Sections)"];
  }
  if (!perms) return ["Custom Permissions"];
  const labels: [keyof PermissionsMatrixState, string][] = [
    ["departments", "Departments"],
    ["courses", "Courses"],
    ["members", "Members & Invites"],
    ["referredStudents", "Referred Students"],
    ["rolesAccess", "Roles & Access"],
    ["activity", "Activity Log"],
  ];
  const pills: string[] = [];
  for (const [key, label] of labels) {
    const p = perms[key];
    if (!p) continue;
    if (p.manage) pills.push(`${label}: Manage`);
    else if (p.view) pills.push(`${label}: View`);
  }
  return pills.length > 0 ? pills : ["View Only (Minimal)"];
}

export function getScopeSummary(
  accessLevel: string,
  scopedIds: number[] | undefined,
  allDepartments: DeptScopeItem[],
): string {
  if (
    accessLevel === "SUPER_ADMIN" ||
    accessLevel === "VC_REGISTRAR" ||
    !scopedIds ||
    scopedIds.length === 0
  ) {
    return "All Departments";
  }
  const names = scopedIds
    .map((id) => allDepartments.find((d) => d.id === id)?.code)
    .filter((code): code is string => Boolean(code));
  return names.length > 0 ? `Scoped: ${names.join(", ")}` : "Scoped Departments";
}

export function permissionsMatrixDiffer(
  levelA: AccessLevelChoice | string,
  permsA: PermissionsMatrixState,
  scopeA: number[],
  levelB: AccessLevelChoice | string,
  permsB: PermissionsMatrixState,
  scopeB: number[],
): boolean {
  const normA =
    levelA === "SUPER_ADMIN" || levelA === "VC_REGISTRAR"
      ? "VC_REGISTRAR"
      : "CUSTOM";
  const normB =
    levelB === "SUPER_ADMIN" || levelB === "VC_REGISTRAR"
      ? "VC_REGISTRAR"
      : "CUSTOM";
  if (normA !== normB) return true;
  if (normA === "VC_REGISTRAR") return false;

  const keys: (keyof PermissionsMatrixState)[] = [
    "departments",
    "courses",
    "members",
    "referredStudents",
    "rolesAccess",
    "activity",
  ];
  for (const k of keys) {
    if (
      (permsA[k]?.view ?? false) !== (permsB[k]?.view ?? false) ||
      (permsA[k]?.manage ?? false) !== (permsB[k]?.manage ?? false)
    ) {
      return true;
    }
  }
  const sA = [...new Set(scopeA)].sort((x, y) => x - y);
  const sB = [...new Set(scopeB)].sort((x, y) => x - y);
  if (sA.length !== sB.length) return true;
  return sA.some((id, idx) => id !== sB[idx]);
}

export function InstituteRolesSection({
  roles,
  members,
  allDepartments,
  canManageRoles,
  onReload,
  onError,
}: {
  roles: RoleRecord[];
  members: MemberRecord[];
  allDepartments: DeptScopeItem[];
  canManageRoles: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
}) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newAccessLevel, setNewAccessLevel] =
    useState<AccessLevelChoice>("CUSTOM");
  const [newPerms, setNewPerms] = useState<PermissionsMatrixState>(
    DEFAULT_CUSTOM_PERMS_MATRIX,
  );
  const [newScopeIds, setNewScopeIds] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);

  const [editingRoleId, setEditingRoleId] = useState<number | null>(null);
  const [editRoleName, setEditRoleName] = useState("");
  const [editRoleDesc, setEditRoleDesc] = useState("");
  const [editRoleLevel, setEditRoleLevel] =
    useState<AccessLevelChoice>("CUSTOM");
  const [editRolePerms, setEditRolePerms] = useState<PermissionsMatrixState>(
    DEFAULT_CUSTOM_PERMS_MATRIX,
  );
  const [editRoleScopeIds, setEditRoleScopeIds] = useState<number[]>([]);
  const [savingRoleDef, setSavingRoleDef] = useState(false);

  // Staff assignment editor state
  const [assignMemberId, setAssignMemberId] = useState<number | null>(null);
  const [assignRoleId, setAssignRoleId] = useState<number>(0);
  const [assignExtraAccess, setAssignExtraAccess] = useState(false);
  const [assignAccessLevel, setAssignAccessLevel] =
    useState<AccessLevelChoice>("CUSTOM");
  const [assignPerms, setAssignPerms] = useState<PermissionsMatrixState>(
    DEFAULT_CUSTOM_PERMS_MATRIX,
  );
  const [assignScopeIds, setAssignScopeIds] = useState<number[]>([]);
  const [savingAssignment, setSavingAssignment] = useState(false);

  const [roleSearch, setRoleSearch] = useState("");
  const debouncedRoleSearch = useDebouncedValue(roleSearch, 250);
  const [rolePage, setRolePage] = useState(1);
  const [rolePageSize, setRolePageSize] = useState(10);
  const [pagedRoles, setPagedRoles] = useState<RoleRecord[]>(roles);
  const [rolePagination, setRolePagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, roles.length),
  );

  const [staffSearch, setStaffSearch] = useState("");
  const debouncedStaffSearch = useDebouncedValue(staffSearch, 250);
  const [staffPage, setStaffPage] = useState(1);
  const [staffPageSize, setStaffPageSize] = useState(10);
  const [pagedMembers, setPagedMembers] = useState<MemberRecord[]>(members);
  const [staffPagination, setStaffPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, members.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);

  const [confirmDeleteRole, setConfirmDeleteRole] =
    useState<RoleRecord | null>(null);
  const [deletingRole, setDeletingRole] = useState(false);

  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchRolesPage = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(rolePage),
        pageSize: String(rolePageSize),
      });
      if (debouncedRoleSearch.trim()) {
        params.set("q", debouncedRoleSearch.trim());
      }
      const res = await fetch(`/api/institute/roles?${params.toString()}`, {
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

  const fetchMembersPage = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(staffPage),
        pageSize: String(staffPageSize),
      });
      if (debouncedStaffSearch.trim()) {
        params.set("q", debouncedStaffSearch.trim());
      }
      const res = await fetch(`/api/institute/members?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedMembers(data.members || []);
        if (data.pagination) setStaffPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [staffPage, staffPageSize, debouncedStaffSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchRolesPage();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchRolesPage]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchMembersPage();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchMembersPage]);

  const refreshAllRolesAndMembers = useCallback(async () => {
    await Promise.all([fetchRolesPage(), fetchMembersPage(), onReload()]);
  }, [fetchRolesPage, fetchMembersPage, onReload]);

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    setCreating(true);
    try {
      const res = await fetch("/api/institute/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          description: newDesc,
          accessLevel: newAccessLevel,
          permissions:
            newAccessLevel === "VC_REGISTRAR" ? FULL_PERMS_MATRIX : newPerms,
          scopedDepartmentIds:
            newAccessLevel === "VC_REGISTRAR" ? [] : newScopeIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to create role.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setNewName("");
      setNewDesc("");
      setNewAccessLevel("CUSTOM");
      setNewPerms(DEFAULT_CUSTOM_PERMS_MATRIX);
      setNewScopeIds([]);
      setShowCreateForm(false);
      const createdMsg = `Created role "${data.role?.name || newName}".`;
      setSuccessMsg(createdMsg);
      showSnackbar(createdMsg);
      await refreshAllRolesAndMembers();
    } finally {
      setCreating(false);
    }
  }

  function startEditRole(role: RoleRecord) {
    onError(null);
    setSuccessMsg(null);
    setEditingRoleId(role.id);
    setEditRoleName(role.name);
    setEditRoleDesc(role.description ?? "");
    setEditRoleLevel(
      role.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM",
    );
    setEditRolePerms(
      role.accessLevel === "VC_REGISTRAR"
        ? FULL_PERMS_MATRIX
        : role.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
    );
    setEditRoleScopeIds(
      Array.isArray(role.scopedDepartmentIds) ? role.scopedDepartmentIds : [],
    );
  }

  async function handleSaveRoleDef(e: React.FormEvent, roleId: number) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    setSavingRoleDef(true);
    try {
      const res = await fetch("/api/institute/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleId,
          name: editRoleName,
          description: editRoleDesc,
          accessLevel: editRoleLevel,
          permissions:
            editRoleLevel === "VC_REGISTRAR"
              ? FULL_PERMS_MATRIX
              : editRolePerms,
          scopedDepartmentIds:
            editRoleLevel === "VC_REGISTRAR" ? [] : editRoleScopeIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update role.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingRoleId(null);
      const roleUpdatedMsg = `Role "${data.role?.name || editRoleName}" updated and synced to assigned staff.`;
      setSuccessMsg(roleUpdatedMsg);
      showSnackbar(roleUpdatedMsg);
      await refreshAllRolesAndMembers();
    } finally {
      setSavingRoleDef(false);
    }
  }

  async function handleDeleteRole(role: RoleRecord) {
    onError(null);
    setSuccessMsg(null);
    setDeletingRole(true);
    try {
      const res = await fetch(`/api/institute/roles?roleId=${role.id}`, {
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
      const deletedMsg = `Deleted role "${role.name}".`;
      setSuccessMsg(deletedMsg);
      showSnackbar(deletedMsg);
      await refreshAllRolesAndMembers();
    } finally {
      setDeletingRole(false);
    }
  }

  function startAssignMember(m: MemberRecord) {
    onError(null);
    setSuccessMsg(null);
    setAssignMemberId(m.id);
    const matchedRoleId =
      m.roleId && roles.some((r) => r.id === m.roleId)
        ? m.roleId
        : roles[0]?.id ?? 0;
    setAssignRoleId(matchedRoleId);
    setAssignExtraAccess(false);
    setAssignAccessLevel(
      m.accessLevel === "VC_REGISTRAR" || m.accessLevel === "SUPER_ADMIN"
        ? "VC_REGISTRAR"
        : "CUSTOM",
    );
    setAssignPerms(
      m.accessLevel === "VC_REGISTRAR" || m.accessLevel === "SUPER_ADMIN"
        ? FULL_PERMS_MATRIX
        : m.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
    );
    setAssignScopeIds(
      Array.isArray(m.scopedDepartmentIds) ? m.scopedDepartmentIds : [],
    );
  }

  function handleSelectAssignRole(nextRoleId: number) {
    setAssignRoleId(nextRoleId);
    const role = roles.find((r) => r.id === nextRoleId);
    if (role && !assignExtraAccess) {
      setAssignAccessLevel(
        role.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM",
      );
      setAssignPerms(
        role.accessLevel === "VC_REGISTRAR"
          ? FULL_PERMS_MATRIX
          : role.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
      );
      setAssignScopeIds(
        Array.isArray(role.scopedDepartmentIds) ? role.scopedDepartmentIds : [],
      );
    }
  }

  function handleToggleAssignExtra(checked: boolean) {
    setAssignExtraAccess(checked);
    const role = roles.find((r) => r.id === assignRoleId);
    if (role) {
      setAssignAccessLevel(
        role.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM",
      );
      setAssignPerms(
        role.accessLevel === "VC_REGISTRAR"
          ? FULL_PERMS_MATRIX
          : role.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
      );
      setAssignScopeIds(
        Array.isArray(role.scopedDepartmentIds) ? role.scopedDepartmentIds : [],
      );
    }
  }

  async function handleSaveAssignment(memberId: number) {
    onError(null);
    setSuccessMsg(null);
    setSavingAssignment(true);
    try {
      const selectedRole = roles.find((r) => r.id === assignRoleId) ?? null;
      const effectiveLevel = selectedRole && !assignExtraAccess
        ? selectedRole.accessLevel
        : assignAccessLevel;
      const effectivePerms =
        effectiveLevel === "VC_REGISTRAR" ? FULL_PERMS_MATRIX : assignPerms;
      const effectiveScope =
        effectiveLevel === "VC_REGISTRAR" ? [] : assignScopeIds;

      const res = await fetch("/api/institute/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId,
          roleId: selectedRole ? selectedRole.id : null,
          accessLevel: effectiveLevel,
          permissions: effectivePerms,
          scopedDepartmentIds: effectiveScope,
          hasExtraAccess: selectedRole ? assignExtraAccess : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update staff role assignment.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setAssignMemberId(null);
      setSuccessMsg("Staff role & access assignment updated.");
      showSnackbar("Staff role & access assignment updated.");
      await refreshAllRolesAndMembers();
    } finally {
      setSavingAssignment(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Reusable Role Builder & Directory */}
      <DataListShell>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Roles &amp; Access Control ({rolePagination.total})
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create reusable, configurable roles and assign them to institute
              staff or member invitations.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center justify-end gap-3 sm:w-auto">
            <DataListSearchInput
              value={roleSearch}
              onChange={(next) => {
                setRoleSearch(next);
                setRolePage(1);
              }}
              placeholder="Search institute roles..."
            />
            {canManageRoles && (
              <button
                type="button"
                onClick={() => {
                  onError(null);
                  setShowCreateForm(true);
                }}
                className="shrink-0 rounded-full bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                + Create New Role
              </button>
            )}
          </div>
        </div>

        {successMsg && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            {successMsg}
          </p>
        )}

        <div className="mt-5">
          <DataListContainer minWidthClass="min-w-[780px]">
            <DataListHeader columnsClass="grid-cols-[minmax(190px,1.8fr)_150px_minmax(200px,1.8fr)_120px_170px]">
              <DataListHeaderCell label="Role" sortable />
              <DataListHeaderCell label="Access & Scope" sortable />
              <DataListHeaderCell label="Permissions" />
              <DataListHeaderCell label="Assigned" sortable />
              <DataListHeaderCell label="Actions" alignRight />
            </DataListHeader>

            {pagedRoles.length === 0 ? (
              <DataListEmpty
                message={
                  !debouncedRoleSearch.trim()
                    ? 'No roles configured yet. Click "+ Create New Role" to define your first role.'
                    : "No roles match your search."
                }
              />
            ) : (
              <DataListBody>
                {pagedRoles.map((role) => {
                  const isEditing = editingRoleId === role.id;
                  const assignedCount = members.filter(
                    (m) => m.roleId === role.id,
                  ).length;
                  const pills = getPermissionPills(
                    role.accessLevel,
                    role.permissions,
                  );
                  const scopeLabel = getScopeSummary(
                    role.accessLevel,
                    role.scopedDepartmentIds,
                    allDepartments,
                  );

                  return (
                    <DataListRow
                      key={role.id}
                      columnsClass="grid-cols-[minmax(190px,1.8fr)_150px_minmax(200px,1.8fr)_120px_170px]"
                      expandedContent={
                        isEditing ? (
                          <form
                            onSubmit={(e) => handleSaveRoleDef(e, role.id)}
                            className="space-y-4"
                          >
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                  Role Name
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editRoleName}
                                  onChange={(e) =>
                                    setEditRoleName(e.target.value)
                                  }
                                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                  Description
                                </label>
                                <input
                                  type="text"
                                  value={editRoleDesc}
                                  onChange={(e) =>
                                    setEditRoleDesc(e.target.value)
                                  }
                                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                />
                              </div>
                            </div>
                            <PermissionMatrixEditor
                              accessLevel={editRoleLevel}
                              onAccessLevelChange={setEditRoleLevel}
                              permissions={editRolePerms}
                              onPermissionsChange={setEditRolePerms}
                              departments={allDepartments}
                              scopedDepartmentIds={editRoleScopeIds}
                              onScopedDepartmentIdsChange={setEditRoleScopeIds}
                            />
                            <button
                              type="submit"
                              disabled={savingRoleDef}
                              className="rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600"
                            >
                              {savingRoleDef
                                ? "Saving..."
                                : "Save Role Configuration"}
                            </button>
                          </form>
                        ) : undefined
                      }
                    >
                      <DataListCell
                        primary={role.name}
                        secondary={role.description || "Institute Role"}
                      />
                      <DataListCell
                        primary={
                          role.accessLevel === "VC_REGISTRAR"
                            ? "VC / Registrar"
                            : "Custom Granular"
                        }
                        secondary={scopeLabel}
                      />
                      <DataListCell
                        primary={`${pills.length} permission${pills.length === 1 ? "" : "s"}`}
                        secondary={pills.slice(0, 3).join(", ")}
                      />
                      <div>
                        <DataListStatusBadge
                          tone="info"
                          label={`${assignedCount} member${assignedCount === 1 ? "" : "s"}`}
                        />
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        {canManageRoles ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                isEditing
                                  ? setEditingRoleId(null)
                                  : startEditRole(role)
                              }
                              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              {isEditing ? "Cancel" : "Configure"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRole(role)}
                              className="rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                            >
                              Delete
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">
                            View only
                          </span>
                        )}
                      </div>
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
      </DataListShell>

      {/* Staff Role Assignments */}
      <DataListShell>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Staff Role Assignments ({staffPagination.total})
            </h4>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Assign any configured role to institute staff, with optional extra
              access tagged as <code>(custom)</code>. Every user remains
              configurable at all times.
            </p>
          </div>
          <DataListSearchInput
            value={staffSearch}
            onChange={(next) => {
              setStaffSearch(next);
              setStaffPage(1);
            }}
            placeholder="Search staff assignments..."
          />
        </div>

        <DataListContainer minWidthClass="min-w-[760px]">
          <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(160px,1.4fr)_120px_190px]">
            <DataListHeaderCell label="Member" sortable />
            <DataListHeaderCell label="Designation" sortable />
            <DataListHeaderCell label="Assigned Role" sortable />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {pagedMembers.length === 0 ? (
            <DataListEmpty
              message={
                !debouncedStaffSearch.trim()
                  ? "No institute members available."
                  : "No staff assignments match your search."
              }
            />
          ) : (
            <DataListBody>
              {pagedMembers.map((m) => {
                const isEditing = assignMemberId === m.id;
                const roleTag = formatMemberRoleTag({
                  roleName: m.roleName,
                  accessLevel: m.accessLevel,
                  isCreator: m.isCreator,
                  hasCustomAccess: m.hasCustomAccess,
                });
                const selectedAssignRole = roles.find(
                  (r) => r.id === assignRoleId,
                );

                return (
                  <DataListRow
                    key={m.id}
                    columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(160px,1.4fr)_120px_190px]"
                    expandedContent={
                      isEditing ? (
                        <div className="space-y-4">
                          {roles.length > 0 && (
                            <div>
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                Assigned Role
                              </label>
                              <select
                                value={assignRoleId}
                                onChange={(e) =>
                                  handleSelectAssignRole(Number(e.target.value))
                                }
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:max-w-sm dark:border-slate-700 dark:bg-slate-900"
                              >
                                {roles.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.name} (
                                    {r.accessLevel === "VC_REGISTRAR"
                                      ? "Full Access"
                                      : "Custom Role"}
                                    )
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {selectedAssignRole && (
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200">
                              <input
                                type="checkbox"
                                checked={assignExtraAccess}
                                onChange={(e) =>
                                  handleToggleAssignExtra(e.target.checked)
                                }
                                className="accent-[#0B1F3A]"
                              />
                              <span>
                                Add extra access on top of &ldquo;
                                {selectedAssignRole.name}&rdquo; (marks role tag
                                as <code>(custom)</code>)
                              </span>
                            </label>
                          )}

                          {(assignExtraAccess || !selectedAssignRole) && (
                            <PermissionMatrixEditor
                              accessLevel={assignAccessLevel}
                              onAccessLevelChange={setAssignAccessLevel}
                              permissions={assignPerms}
                              onPermissionsChange={setAssignPerms}
                              departments={allDepartments}
                              scopedDepartmentIds={assignScopeIds}
                              onScopedDepartmentIdsChange={setAssignScopeIds}
                            />
                          )}

                          <button
                            type="button"
                            disabled={savingAssignment}
                            onClick={() => handleSaveAssignment(m.id)}
                            className="rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600"
                          >
                            {savingAssignment
                              ? "Saving..."
                              : "Save Staff Assignment"}
                          </button>
                        </div>
                      ) : undefined
                    }
                  >
                    <DataListCell
                      primary={m.fullName || m.email}
                      secondary={`${m.memberCode ? `${m.memberCode} · ` : ""}${m.email}`}
                    />
                    <DataListCell primary={m.designation} />
                    <DataListCell
                      primary={roleTag}
                      secondary={
                        m.hasCustomAccess ? "Custom override" : "Role defaults"
                      }
                    />
                    <div>
                      <DataListStatusBadge
                        tone={
                          m.isCreator || m.accessLevel === "SUPER_ADMIN"
                            ? "info"
                            : m.hasCustomAccess
                              ? "warning"
                              : "success"
                        }
                        label={
                          m.isCreator || m.accessLevel === "SUPER_ADMIN"
                            ? "Creator"
                            : m.hasCustomAccess
                              ? "Custom"
                              : "Assigned"
                        }
                      />
                    </div>
                    <div className="flex justify-end">
                      {canManageRoles ? (
                        <button
                          type="button"
                          onClick={() =>
                            isEditing
                              ? setAssignMemberId(null)
                              : startAssignMember(m)
                          }
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          {isEditing ? "Cancel" : "Configure Access"}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">
                          View only
                        </span>
                      )}
                    </div>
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
      </DataListShell>

      {/* Create Institute Role Modal */}
      <ActionModal
        open={showCreateForm && canManageRoles}
        title="Create Institute Role"
        subtitle="Define reusable permissions and department scope for staff."
        maxWidthClass="max-w-3xl"
        onClose={() => setShowCreateForm(false)}
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Role Name
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Admissions Coordinator"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Description (Optional)
              </label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="e.g. Reviews referred applicants and manages courses"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          <PermissionMatrixEditor
            accessLevel={newAccessLevel}
            onAccessLevelChange={setNewAccessLevel}
            permissions={newPerms}
            onPermissionsChange={setNewPerms}
            departments={allDepartments}
            scopedDepartmentIds={newScopeIds}
            onScopedDepartmentIdsChange={setNewScopeIds}
          />

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-[#0B1F3A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {creating ? "Creating..." : "Create Role"}
            </button>
          </div>
        </form>
      </ActionModal>

      <ConfirmDeleteModal
        open={confirmDeleteRole !== null}
        title="Delete Institute Role"
        itemName={confirmDeleteRole?.name || ""}
        warningMessage="Deleting this role permanently removes it from your role directory."
        busy={deletingRole}
        onCancel={() => setConfirmDeleteRole(null)}
        onConfirm={() => {
          if (confirmDeleteRole) void handleDeleteRole(confirmDeleteRole);
        }}
      />
    </div>
  );
}
