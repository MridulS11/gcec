"use client";

import { useMemo, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import {
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListRow,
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
}

export interface A2APermissionsMatrixState {
  students: A2ASectionPermState;
  institutes: A2ASectionPermState;
  scholarships: A2ASectionPermState;
  staff: A2ASectionPermState;
  rolesAccess: A2ASectionPermState;
  activity?: A2ASectionPermState;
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
  activity: { view: true, manage: true },
};

const A2A_DEFAULT_CUSTOM_MATRIX: A2APermissionsMatrixState = {
  students: { view: true, manage: false },
  institutes: { view: true, manage: false },
  scholarships: { view: true, manage: false },
  staff: { view: false, manage: false },
  rolesAccess: { view: false, manage: false },
  activity: { view: false, manage: false },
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
    if (p.manage && sec.key !== "activity") pills.push(`${sec.label}: Manage`);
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
  const sA = [...new Set(scopeA)].sort((x, y) => x - y);
  const sB = [...new Set(scopeB)].sort((x, y) => x - y);
  if (sA.length !== sB.length) return true;
  return sA.some((id, idx) => id !== sB[idx]);
}

function A2APermissionMatrixEditor({
  accessLevel,
  onAccessLevelChange,
  permissions,
  onPermissionsChange,
  departments,
  scopedDepartmentIds,
  onScopedDepartmentIdsChange,
}: {
  accessLevel: "SUPER_ADMIN" | "CUSTOM";
  onAccessLevelChange: (lvl: "SUPER_ADMIN" | "CUSTOM") => void;
  permissions: A2APermissionsMatrixState;
  onPermissionsChange: (next: A2APermissionsMatrixState) => void;
  departments: A2ADepartmentItem[];
  scopedDepartmentIds: number[];
  onScopedDepartmentIdsChange: (ids: number[]) => void;
}) {
  function togglePerm(
    section: keyof A2APermissionsMatrixState,
    field: "view" | "manage",
    checked: boolean,
  ) {
    const current = permissions[section] ?? { view: false, manage: false };
    const nextSec: A2ASectionPermState =
      field === "manage"
        ? { view: checked ? true : current.view, manage: checked }
        : { view: checked, manage: checked ? current.manage : false };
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
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
          Access Level
        </label>
        <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onAccessLevelChange("SUPER_ADMIN")}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
              accessLevel === "SUPER_ADMIN"
                ? "border-[#0B1F3A] bg-[#0B1F3A] text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <p className="font-bold">A2A Super-Admin</p>
            <p
              className={`mt-0.5 text-[11px] ${
                accessLevel === "SUPER_ADMIN"
                  ? "text-amber-300"
                  : "text-slate-500"
              }`}
            >
              Full access across all A2A sections &amp; departments
            </p>
          </button>
          <button
            type="button"
            onClick={() => onAccessLevelChange("CUSTOM")}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
              accessLevel === "CUSTOM"
                ? "border-[#0B1F3A] bg-[#0B1F3A] text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <p className="font-bold">Custom / Granular Access</p>
            <p
              className={`mt-0.5 text-[11px] ${
                accessLevel === "CUSTOM" ? "text-amber-300" : "text-slate-500"
              }`}
            >
              Choose exact A2A section permissions &amp; department scope
            </p>
          </button>
        </div>
      </div>

      {accessLevel === "CUSTOM" && (
        <>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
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
                    <p className="text-[11px] text-slate-500">{sec.desc}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={permissions[sec.key]?.view ?? false}
                        onChange={(e) =>
                          togglePerm(sec.key, "view", e.target.checked)
                        }
                        className="accent-[#0B1F3A]"
                      />
                      View
                    </label>
                    {sec.key !== "activity" && (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={permissions[sec.key]?.manage ?? false}
                          onChange={(e) =>
                            togglePerm(sec.key, "manage", e.target.checked)
                          }
                          className="accent-[#0B1F3A]"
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
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                A2A Department Scope
              </p>
              {scopedDepartmentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onScopedDepartmentIdsChange([])}
                  className="text-[11px] font-semibold text-blue-700 hover:underline"
                >
                  Reset to All Departments
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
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
                    className="accent-[#0B1F3A]"
                  />
                  <span>
                    {d.name}{" "}
                    <span className="font-mono text-[10px] text-slate-400">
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
  onReload,
  onError,
}: {
  departments: A2ADepartmentItem[];
  roles: A2ARoleRecord[];
  staffMembers: A2AStaffMemberRecord[];
  invitations: A2AStaffInvitationRecord[];
  canManageStaff: boolean;
  canManageRoles: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
}) {
  const [subTab, setSubTab] = useState<
    "STAFF_INVITES" | "ROLES_ACCESS" | "DEPARTMENTS"
  >("STAFF_INVITES");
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
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  // Send Invite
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

  // Departments Tab State
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [deptScope, setDeptScope] = useState("");

  const [saving, setSaving] = useState(false);

  const pendingInvites = invitations.filter((i) => i.status === "PENDING");
  const effectiveInviteRoleId =
    inviteRoleId && roles.some((r) => r.id === inviteRoleId)
      ? inviteRoleId
      : (roles[0]?.id ?? 0);
  const selectedInviteRole =
    roles.find((r) => r.id === effectiveInviteRoleId) ?? null;

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffMembers.filter((m) => {
      if (q) {
        const match =
          (m.fullName || "").toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          (m.phone || "").toLowerCase().includes(q) ||
          (m.staffCode || "").toLowerCase().includes(q) ||
          String(m.id).includes(q);
        if (!match) return false;
      }

      if (roleFilter !== "ALL") {
        if (roleFilter === "SUPER_ADMIN") {
          if (!m.isSuperAdmin && m.accessLevel !== "SUPER_ADMIN") return false;
        } else if (roleFilter === "UNASSIGNED") {
          if (m.roleId || m.isSuperAdmin || m.accessLevel === "SUPER_ADMIN") {
            return false;
          }
        } else if (roleFilter.startsWith("ROLE:")) {
          if (m.roleId !== Number(roleFilter.slice(5))) return false;
        }
      }

      if (deptFilter !== "ALL") {
        const scoped = Array.isArray(m.scopedDepartmentIds)
          ? m.scopedDepartmentIds
          : [];
        const isAll =
          m.isSuperAdmin ||
          m.accessLevel === "SUPER_ADMIN" ||
          scoped.length === 0;
        if (deptFilter === "ALL_DEPTS") {
          if (!isAll) return false;
        } else if (deptFilter.startsWith("DEPT:")) {
          if (!scoped.includes(Number(deptFilter.slice(5)))) return false;
        }
      }

      return true;
    });
  }, [staffMembers, staffSearch, roleFilter, deptFilter]);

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
    setConfirmRemoveId(null);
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
      await onReload();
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
      setConfirmRemoveId(null);
      const removeMsg = `Removed ${m.fullName || m.email} from A2A staff.`;
      setSuccessMsg(removeMsg);
      showSnackbar(removeMsg);
      await onReload();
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
      await onReload();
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
      await onReload();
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
      await onReload();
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
      await onReload();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRoleDef(role: A2ARoleRecord) {
    onError(null);
    setSuccessMsg(null);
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
    const deletedRoleMsg = `Deleted A2A role "${role.name}".`;
    setSuccessMsg(deletedRoleMsg);
    showSnackbar(deletedRoleMsg);
    await onReload();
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
      const deptMsg = `Added A2A department "${data.department?.name || deptName}".`;
      setSuccessMsg(deptMsg);
      showSnackbar(deptMsg);
      await onReload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div>
          <h3 className="text-base font-bold text-[#0B1F3A]">
            Manage A2A Staff, Roles &amp; Departments
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure A2A departments, build granular roles, and manage A2A
            headquarters/mission staff access.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubTab("STAFF_INVITES")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "STAFF_INVITES"
                ? "bg-[#0B1F3A] text-white"
                : "text-slate-600 hover:text-[#0B1F3A]"
            }`}
          >
            Staff &amp; Invites ({staffMembers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("ROLES_ACCESS")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "ROLES_ACCESS"
                ? "bg-[#0B1F3A] text-white"
                : "text-slate-600 hover:text-[#0B1F3A]"
            }`}
          >
            Roles &amp; Access ({roles.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("DEPARTMENTS")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "DEPARTMENTS"
                ? "bg-[#0B1F3A] text-white"
                : "text-slate-600 hover:text-[#0B1F3A]"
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
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h4 className="text-sm font-bold text-[#0B1F3A]">
                A2A Staff Directory &amp; Invites
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Search staff by name, email, contact number, or Staff ID, or
                invite new A2A staff with an attached role.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setDivision("VIEW_STAFF")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  division === "VIEW_STAFF"
                    ? "bg-[#0B1F3A] text-white"
                    : "text-slate-600 hover:text-[#0B1F3A]"
                }`}
              >
                Staff ({staffMembers.length})
              </button>
              <button
                type="button"
                onClick={() => setDivision("SEND_INVITES")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  division === "SEND_INVITES"
                    ? "bg-[#0B1F3A] text-white"
                    : "text-slate-600 hover:text-[#0B1F3A]"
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
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Search A2A Staff
                    </label>
                    <input
                      type="search"
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      placeholder="Search by name, email, contact number, or Staff ID..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Department
                    </label>
                    <select
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value)}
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
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Role
                    </label>
                    <select
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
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

                {filteredStaff.length === 0 ? (
                  <DataListEmpty message="No A2A staff match your filters." />
                ) : (
                  <DataListBody>
                    {filteredStaff.map((m) => {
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
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                      Role
                                    </label>
                                    <select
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
                                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200">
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
                                      className="accent-[#0B1F3A]"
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
                                  className="rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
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
                            secondary={m.phone || m.address || "HQ Staff"}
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
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {(canManageRoles || canManageStaff) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    isEditing
                                      ? setEditingStaffId(null)
                                      : startEditStaff(m)
                                  }
                                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                >
                                  {isEditing ? "Cancel" : "Access"}
                                </button>
                                {!m.isSuperAdmin &&
                                  (confirmRemoveId === m.id ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={removingId === m.id}
                                        onClick={() => handleRemoveStaff(m)}
                                        className="rounded-xl bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRemoveId(null)}
                                        className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                                      >
                                        No
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRemoveId(m.id)}
                                      className="rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                                    >
                                      Remove
                                    </button>
                                  ))}
                              </>
                            )}
                          </div>
                        </DataListRow>
                      );
                    })}
                  </DataListBody>
                )}
              </DataListContainer>
            </div>
          )}

          {division === "SEND_INVITES" && (
            <div className="mt-5 space-y-6">
              {canManageStaff && (
                <form
                  onSubmit={handleSendInvite}
                  className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Staff Email
                      </label>
                      <input
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="officer@gcec.gov.in"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Designation
                      </label>
                      <input
                        type="text"
                        required
                        value={inviteDesignation}
                        onChange={(e) => setInviteDesignation(e.target.value)}
                        placeholder="e.g. HQ Scrutiny Officer, Zonal Lead"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Attach A2A Role (Required)
                      </label>
                      {selectedInviteRole && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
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
                    <select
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
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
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
                      className="accent-[#0B1F3A]"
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

                  <button
                    type="submit"
                    disabled={sendingInvite}
                    className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                  >
                    {sendingInvite ? "Sending..." : "Send A2A Staff Invite"}
                  </button>
                </form>
              )}

              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Sent A2A Invitations ({invitations.length})
                </p>
                <DataListContainer minWidthClass="min-w-[740px]">
                  <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(150px,1.3fr)_120px_170px]">
                    <DataListHeaderCell label="Invited User" sortable />
                    <DataListHeaderCell label="Designation" sortable />
                    <DataListHeaderCell label="Assigned Role" sortable />
                    <DataListHeaderCell label="Status" sortable />
                    <DataListHeaderCell label="Actions" alignRight />
                  </DataListHeader>

                  {invitations.length === 0 ? (
                    <DataListEmpty message="No A2A invitations sent yet." />
                  ) : (
                    <DataListBody>
                      {invitations.map((inv) => {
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
                                  <select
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
                                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200">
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
                                            selectedInvRole
                                              .scopedDepartmentIds || [],
                                          );
                                        }}
                                        className="accent-[#0B1F3A]"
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
                                      onScopedDepartmentIdsChange={
                                        setInvScopeIds
                                      }
                                    />
                                  )}

                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => handleSaveInviteRole(inv.id)}
                                    className="rounded-xl bg-[#0B1F3A] px-4 py-1.5 text-xs font-semibold text-white dark:bg-blue-600"
                                  >
                                    {saving
                                      ? "Saving..."
                                      : "Save Invite Access"}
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
                            <div className="flex justify-end">
                              {inv.status === "PENDING" &&
                              (canManageRoles || canManageStaff) ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    isEditing
                                      ? setEditingInviteId(null)
                                      : startEditInvite(inv)
                                  }
                                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                >
                                  {isEditing ? "Cancel" : "Configure"}
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400">
                                  —
                                </span>
                              )}
                            </div>
                          </DataListRow>
                        );
                      })}
                    </DataListBody>
                  )}
                </DataListContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: ROLES & ACCESS */}
      {subTab === "ROLES_ACCESS" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-[#0B1F3A]">
                A2A Roles &amp; Access Definitions ({roles.length})
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Create configurable roles for A2A Portal operations and assign
                them to staff.
              </p>
            </div>
            {canManageRoles && (
              <button
                type="button"
                onClick={() => setShowCreateRole((prev) => !prev)}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c]"
              >
                {showCreateRole ? "Cancel" : "+ Create A2A Role"}
              </button>
            )}
          </div>

          {showCreateRole && canManageRoles && (
            <form
              onSubmit={handleCreateRole}
              className="mt-4 space-y-4 rounded-xl border border-blue-200 bg-blue-50/30 p-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="Role Name (e.g. Student Scrutiny Officer)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Description (optional)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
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

              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-semibold text-white"
              >
                {saving ? "Creating..." : "Create A2A Role"}
              </button>
            </form>
          )}

          <div className="mt-5">
            <DataListContainer minWidthClass="min-w-[780px]">
              <DataListHeader columnsClass="grid-cols-[minmax(190px,1.8fr)_150px_minmax(200px,1.8fr)_110px_170px]">
                <DataListHeaderCell label="Role" sortable />
                <DataListHeaderCell label="Access Level" sortable />
                <DataListHeaderCell label="Permissions & Scope" />
                <DataListHeaderCell label="Status" sortable />
                <DataListHeaderCell label="Actions" alignRight />
              </DataListHeader>

              {roles.length === 0 ? (
                <DataListEmpty message="No A2A roles defined yet." />
              ) : (
                <DataListBody>
                  {roles.map((role) => {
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
                                <input
                                  type="text"
                                  required
                                  value={editRoleName}
                                  onChange={(e) =>
                                    setEditRoleName(e.target.value)
                                  }
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                />
                                <input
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
                                className="rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white dark:bg-blue-600"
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
                        <div className="flex items-center justify-end gap-1.5">
                          {canManageRoles ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  isEditing
                                    ? setEditingRoleId(null)
                                    : startEditRoleDef(role)
                                }
                                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                {isEditing ? "Cancel" : "Configure"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRoleDef(role)}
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
          </div>
        </div>
      )}

      {/* SUBTAB 3: A2A DEPARTMENTS */}
      {subTab === "DEPARTMENTS" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h4 className="text-sm font-bold text-[#0B1F3A]">
            A2A Departments ({departments.length})
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            Departments used for scoping A2A staff permissions and activity
            logs.
          </p>

          {canManageStaff && (
            <form
              onSubmit={handleAddDepartment}
              className="mt-4 grid gap-2.5 sm:grid-cols-4"
            >
              <input
                type="text"
                required
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                placeholder="Code (e.g. SCHEME_EU)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs uppercase"
              />
              <input
                type="text"
                required
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Department Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={deptScope}
                onChange={(e) => setDeptScope(e.target.value)}
                placeholder="Region / Scope (optional)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c]"
              >
                Add Department
              </button>
            </form>
          )}

          <div className="mt-5">
            <DataListContainer minWidthClass="min-w-[540px]">
              <DataListHeader columnsClass="grid-cols-[minmax(220px,2fr)_minmax(180px,1.5fr)_130px]">
                <DataListHeaderCell label="Department" sortable />
                <DataListHeaderCell label="Region / Scope" sortable />
                <DataListHeaderCell label="Status" sortable />
              </DataListHeader>

              {departments.length === 0 ? (
                <DataListEmpty message="No A2A departments added yet." />
              ) : (
                <DataListBody>
                  {departments.map((d) => (
                    <DataListRow
                      key={d.id}
                      columnsClass="grid-cols-[minmax(220px,2fr)_minmax(180px,1.5fr)_130px]"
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
                    </DataListRow>
                  ))}
                </DataListBody>
              )}
            </DataListContainer>
          </div>
        </div>
      )}
    </div>
  );
}
