"use client";

import { useMemo, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import {
  PermissionMatrixEditor,
  type AccessLevelChoice,
  type DeptScopeItem,
  type PermissionsMatrixState,
} from "./PermissionMatrixEditor";
import {
  DEFAULT_CUSTOM_PERMS_MATRIX,
  FULL_PERMS_MATRIX,
  formatMemberRoleTag,
  getPermissionPills,
  getScopeSummary,
  permissionsMatrixDiffer,
  type InvitationRecord,
  type MemberRecord,
  type RoleRecord,
} from "./InstituteRolesSection";

export function InstituteMembersSection({
  members,
  invitations,
  roles,
  allDepartments,
  canManageMembers,
  canManageRoles,
  onReload,
  onError,
  onNavigateToRoles,
}: {
  members: MemberRecord[];
  invitations: InvitationRecord[];
  roles: RoleRecord[];
  allDepartments: DeptScopeItem[];
  canManageMembers: boolean;
  canManageRoles: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
  onNavigateToRoles: () => void;
}) {
  const [division, setDivision] = useState<"VIEW_MEMBERS" | "SEND_INVITES">(
    "VIEW_MEMBERS",
  );

  // Members Search & Filter state (Division 1)
  const [memberSearch, setMemberSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");

  // Send Invite state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteDesignation, setInviteDesignation] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);
  const [addExtraAccess, setAddExtraAccess] = useState(false);
  const [inviteAccessLevel, setInviteAccessLevel] =
    useState<AccessLevelChoice>("CUSTOM");
  const [invitePermissions, setInvitePermissions] =
    useState<PermissionsMatrixState>(DEFAULT_CUSTOM_PERMS_MATRIX);
  const [inviteScopedDeptIds, setInviteScopedDeptIds] = useState<number[]>([]);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);

  // Inline Member Role Assign state (Division 1)
  const [editingMemberId, setEditingMemberId] = useState<number | null>(null);
  const [memberRoleId, setMemberRoleId] = useState<number>(0);
  const [memberExtraAccess, setMemberExtraAccess] = useState(false);
  const [memberAccessLevel, setMemberAccessLevel] =
    useState<AccessLevelChoice>("CUSTOM");
  const [memberPerms, setMemberPerms] = useState<PermissionsMatrixState>(
    DEFAULT_CUSTOM_PERMS_MATRIX,
  );
  const [memberScopeIds, setMemberScopeIds] = useState<number[]>([]);

  // Inline Pending Invite Edit state (Division 2)
  const [editingInviteId, setEditingInviteId] = useState<number | null>(null);
  const [invRoleId, setInvRoleId] = useState<number>(0);
  const [invExtraAccess, setInvExtraAccess] = useState(false);
  const [invAccessLevel, setInvAccessLevel] =
    useState<AccessLevelChoice>("CUSTOM");
  const [invPerms, setInvPerms] = useState<PermissionsMatrixState>(
    DEFAULT_CUSTOM_PERMS_MATRIX,
  );
  const [invScopeIds, setInvScopeIds] = useState<number[]>([]);

  const [savingUpdate, setSavingUpdate] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<number | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const effectiveInviteRoleId =
    selectedRoleId && roles.some((r) => r.id === selectedRoleId)
      ? selectedRoleId
      : (roles[0]?.id ?? 0);
  const selectedInviteRole =
    roles.find((r) => r.id === effectiveInviteRoleId) ?? null;

  const pendingInvites = invitations.filter((inv) => inv.status === "PENDING");

  const parentDepartments = useMemo(
    () => allDepartments.filter((d) => !d.parentDepartmentId),
    [allDepartments],
  );
  const subDeptsByParent = useMemo(() => {
    const map = new Map<number, DeptScopeItem[]>();
    for (const d of allDepartments) {
      if (d.parentDepartmentId) {
        const list = map.get(d.parentDepartmentId) ?? [];
        list.push(d);
        map.set(d.parentDepartmentId, list);
      }
    }
    return map;
  }, [allDepartments]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (q) {
        const nameMatch = (m.fullName || "").toLowerCase().includes(q);
        const emailMatch = m.email.toLowerCase().includes(q);
        const phoneMatch = (m.phone || "").toLowerCase().includes(q);
        const codeMatch = (m.memberCode || "").toLowerCase().includes(q);
        const numericIdMatch = String(m.id).includes(q);
        if (
          !nameMatch &&
          !emailMatch &&
          !phoneMatch &&
          !codeMatch &&
          !numericIdMatch
        ) {
          return false;
        }
      }

      if (roleFilter !== "ALL") {
        if (roleFilter === "SUPER_ADMIN") {
          if (!m.isCreator && m.accessLevel !== "SUPER_ADMIN") return false;
        } else if (roleFilter === "UNASSIGNED") {
          if (m.roleId || m.isCreator || m.accessLevel === "SUPER_ADMIN") {
            return false;
          }
        } else if (roleFilter.startsWith("ROLE:")) {
          const targetRoleId = Number(roleFilter.slice(5));
          if (m.roleId !== targetRoleId) return false;
        }
      }

      if (departmentFilter !== "ALL") {
        const scoped = Array.isArray(m.scopedDepartmentIds)
          ? m.scopedDepartmentIds
          : [];
        const isInstituteWide =
          m.isCreator ||
          m.accessLevel === "SUPER_ADMIN" ||
          m.accessLevel === "VC_REGISTRAR" ||
          scoped.length === 0;

        if (departmentFilter === "INSTITUTE_WIDE") {
          if (!isInstituteWide) return false;
        } else if (departmentFilter.startsWith("DEPT:")) {
          const targetDeptId = Number(departmentFilter.slice(5));
          const targetDept = allDepartments.find((d) => d.id === targetDeptId);
          const childIds = new Set(
            (subDeptsByParent.get(targetDeptId) ?? []).map((c) => c.id),
          );
          const directMatch = scoped.includes(targetDeptId);
          const parentMatch = Boolean(
            targetDept?.parentDepartmentId &&
              scoped.includes(targetDept.parentDepartmentId),
          );
          const childMatch = scoped.some((id) => childIds.has(id));
          if (!directMatch && !parentMatch && !childMatch) {
            return false;
          }
        }
      }

      return true;
    });
  }, [
    members,
    memberSearch,
    roleFilter,
    departmentFilter,
    allDepartments,
    subDeptsByParent,
  ]);

  const hasActiveMemberFilters =
    memberSearch.trim().length > 0 ||
    roleFilter !== "ALL" ||
    departmentFilter !== "ALL";

  function syncInviteEditorFromRole(role: RoleRecord | null) {
    if (!role) return;
    setInviteAccessLevel(
      role.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM",
    );
    setInvitePermissions(
      role.accessLevel === "VC_REGISTRAR"
        ? FULL_PERMS_MATRIX
        : role.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
    );
    setInviteScopedDeptIds(
      Array.isArray(role.scopedDepartmentIds) ? role.scopedDepartmentIds : [],
    );
  }

  function handleSelectInviteRole(nextRoleId: number) {
    setSelectedRoleId(nextRoleId);
    const role = roles.find((r) => r.id === nextRoleId) ?? null;
    syncInviteEditorFromRole(role);
  }

  function handleToggleInviteExtra(checked: boolean) {
    setAddExtraAccess(checked);
    if (checked && selectedInviteRole) {
      syncInviteEditorFromRole(selectedInviteRole);
    }
  }

  const previewInviteCustom =
    Boolean(selectedInviteRole) &&
    addExtraAccess &&
    permissionsMatrixDiffer(
      inviteAccessLevel,
      inviteAccessLevel === "VC_REGISTRAR"
        ? FULL_PERMS_MATRIX
        : invitePermissions,
      inviteAccessLevel === "VC_REGISTRAR" ? [] : inviteScopedDeptIds,
      selectedInviteRole!.accessLevel,
      selectedInviteRole!.accessLevel === "VC_REGISTRAR"
        ? FULL_PERMS_MATRIX
        : selectedInviteRole!.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
      selectedInviteRole!.scopedDepartmentIds || [],
    );

  async function handleSendInvite(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setInviteSuccess(null);
    if (!effectiveInviteRoleId) {
      onError("Please create and select a role before sending an invite.");
      return;
    }

    setSendingInvite(true);
    try {
      const res = await fetch("/api/institute/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitedEmail: inviteEmail,
          designation: inviteDesignation,
          roleId: effectiveInviteRoleId,
          addExtraAccess,
          accessLevel: addExtraAccess ? inviteAccessLevel : undefined,
          permissions: addExtraAccess
            ? inviteAccessLevel === "VC_REGISTRAR"
              ? FULL_PERMS_MATRIX
              : invitePermissions
            : undefined,
          scopedDepartmentIds: addExtraAccess
            ? inviteAccessLevel === "VC_REGISTRAR"
              ? []
              : inviteScopedDeptIds
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to send invite.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const invMsg = `Invitation sent to ${inviteEmail}.`;
      setInviteSuccess(invMsg);
      showSnackbar(invMsg);
      setInviteEmail("");
      setInviteDesignation("");
      setAddExtraAccess(false);
      setInviteScopedDeptIds([]);
      await onReload();
    } finally {
      setSendingInvite(false);
    }
  }

  function startEditMember(m: MemberRecord) {
    onError(null);
    setActionSuccess(null);
    setEditingMemberId(m.id);
    const matchedId =
      m.roleId && roles.some((r) => r.id === m.roleId)
        ? m.roleId
        : (roles[0]?.id ?? 0);
    setMemberRoleId(matchedId);
    setMemberExtraAccess(false);
    setMemberAccessLevel(
      m.accessLevel === "VC_REGISTRAR" || m.accessLevel === "SUPER_ADMIN"
        ? "VC_REGISTRAR"
        : "CUSTOM",
    );
    setMemberPerms(
      m.accessLevel === "VC_REGISTRAR" || m.accessLevel === "SUPER_ADMIN"
        ? FULL_PERMS_MATRIX
        : m.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
    );
    setMemberScopeIds(
      Array.isArray(m.scopedDepartmentIds) ? m.scopedDepartmentIds : [],
    );
  }

  async function handleSaveMemberUpdate(memberId: number) {
    onError(null);
    setActionSuccess(null);
    setSavingUpdate(true);
    try {
      const role = roles.find((r) => r.id === memberRoleId) ?? null;
      const effectiveLevel =
        role && !memberExtraAccess ? role.accessLevel : memberAccessLevel;
      const effectivePerms =
        effectiveLevel === "VC_REGISTRAR" ? FULL_PERMS_MATRIX : memberPerms;
      const effectiveScope =
        effectiveLevel === "VC_REGISTRAR" ? [] : memberScopeIds;

      const res = await fetch("/api/institute/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId,
          roleId: role ? role.id : null,
          accessLevel: effectiveLevel,
          permissions: effectivePerms,
          scopedDepartmentIds: effectiveScope,
          hasExtraAccess: role ? memberExtraAccess : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update member role.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingMemberId(null);
      setActionSuccess("Member role and access updated.");
      showSnackbar("Member role and access updated.");
      await onReload();
    } finally {
      setSavingUpdate(false);
    }
  }

  function startEditInvite(inv: InvitationRecord) {
    onError(null);
    setActionSuccess(null);
    setEditingInviteId(inv.id);
    const matchedId =
      inv.roleId && roles.some((r) => r.id === inv.roleId)
        ? inv.roleId
        : (roles[0]?.id ?? 0);
    setInvRoleId(matchedId);
    setInvExtraAccess(false);
    setInvAccessLevel(
      inv.accessLevel === "VC_REGISTRAR" ? "VC_REGISTRAR" : "CUSTOM",
    );
    setInvPerms(
      inv.accessLevel === "VC_REGISTRAR"
        ? FULL_PERMS_MATRIX
        : inv.permissions || DEFAULT_CUSTOM_PERMS_MATRIX,
    );
    setInvScopeIds(
      Array.isArray(inv.scopedDepartmentIds) ? inv.scopedDepartmentIds : [],
    );
  }

  async function handleSaveInviteUpdate(invitationId: number) {
    onError(null);
    setActionSuccess(null);
    setSavingUpdate(true);
    try {
      const role = roles.find((r) => r.id === invRoleId) ?? null;
      const effectiveLevel =
        role && !invExtraAccess ? role.accessLevel : invAccessLevel;
      const effectivePerms =
        effectiveLevel === "VC_REGISTRAR" ? FULL_PERMS_MATRIX : invPerms;
      const effectiveScope =
        effectiveLevel === "VC_REGISTRAR" ? [] : invScopeIds;

      const res = await fetch("/api/institute/roles", {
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
        const msg = data.error || "Failed to update invitation.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingInviteId(null);
      setActionSuccess("Pending invitation access updated.");
      showSnackbar("Pending invitation access updated.");
      await onReload();
    } finally {
      setSavingUpdate(false);
    }
  }

  async function handleRemoveMember(m: MemberRecord) {
    onError(null);
    setActionSuccess(null);
    setRemovingMemberId(m.id);
    try {
      const res = await fetch(`/api/institute/members?memberId=${m.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to remove member.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setConfirmRemoveId(null);
      if (editingMemberId === m.id) setEditingMemberId(null);
      const removedMsg = `Removed ${m.fullName || m.email} from the institute.`;
      setActionSuccess(removedMsg);
      showSnackbar(removedMsg);
      await onReload();
    } finally {
      setRemovingMemberId(null);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-[#0B1F3A]">
            Members &amp; Invites
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            View active institute members or send role-based invitations with
            optional custom access.
          </p>
        </div>

        {/* 2 Clear Divisions */}
        <div
          role="tablist"
          aria-label="Members and Invites Divisions"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={division === "VIEW_MEMBERS"}
            onClick={() => setDivision("VIEW_MEMBERS")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              division === "VIEW_MEMBERS"
                ? "bg-[#0B1F3A] text-white shadow-2xs"
                : "text-slate-600 hover:text-[#0B1F3A]"
            }`}
          >
            Members ({members.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={division === "SEND_INVITES"}
            onClick={() => setDivision("SEND_INVITES")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              division === "SEND_INVITES"
                ? "bg-[#0B1F3A] text-white shadow-2xs"
                : "text-slate-600 hover:text-[#0B1F3A]"
            }`}
          >
            Send Invites ({pendingInvites.length} pending)
          </button>
        </div>
      </div>

      {(inviteSuccess || actionSuccess) && (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          {inviteSuccess || actionSuccess}
        </p>
      )}

      {/* DIVISION 1: VIEW MEMBERS & INFO */}
      {division === "VIEW_MEMBERS" && (
        <div className="mt-5 space-y-4">
          {/* Search Box & Filters (Department / Role) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="grid gap-2.5 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Search Members
                </label>
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search by name, email ID, contact number, or Member ID..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Filter by Department
                </label>
                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="ALL">All Departments</option>
                  <option value="INSTITUTE_WIDE">
                    Institute-Wide (All Depts)
                  </option>
                  {parentDepartments.map((parent) => {
                    const children = subDeptsByParent.get(parent.id) ?? [];
                    return [
                      <option key={`dept-${parent.id}`} value={`DEPT:${parent.id}`}>
                        {parent.name} ({parent.code})
                      </option>,
                      ...children.map((sub) => (
                        <option key={`dept-${sub.id}`} value={`DEPT:${sub.id}`}>
                          ↳ {sub.name} ({sub.code})
                        </option>
                      )),
                    ];
                  })}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Filter by Role
                </label>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="ALL">All Roles</option>
                  <option value="SUPER_ADMIN">Institute Super-Admin</option>
                  {roles.map((r) => (
                    <option key={`role-${r.id}`} value={`ROLE:${r.id}`}>
                      {r.name}
                    </option>
                  ))}
                  <option value="UNASSIGNED">Custom / Unassigned Role</option>
                </select>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Showing {filteredMembers.length} of {members.length} member
                {members.length === 1 ? "" : "s"}
              </span>
              {hasActiveMemberFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setMemberSearch("");
                    setRoleFilter("ALL");
                    setDepartmentFilter("ALL");
                  }}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
              {members.length === 0
                ? "No institute members found yet."
                : "No members match the selected search or filters."}
            </p>
          ) : (
            filteredMembers.map((m) => {
              const isEditing = editingMemberId === m.id;
              const roleTag = formatMemberRoleTag({
                roleName: m.roleName,
                accessLevel: m.accessLevel,
                isCreator: m.isCreator,
                hasCustomAccess: m.hasCustomAccess,
              });
              const pills = getPermissionPills(m.accessLevel, m.permissions);
              const scopeLabel = getScopeSummary(
                m.accessLevel,
                m.scopedDepartmentIds,
                allDepartments,
              );
              const selectedRole =
                roles.find((r) => r.id === memberRoleId) ?? null;

              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0B1F3A]">
                          {m.fullName || m.email}
                        </span>
                        {m.memberCode && (
                          <span className="rounded bg-[#0B1F3A] px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            {m.memberCode}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            m.hasCustomAccess
                              ? "border border-amber-300 bg-amber-100 text-amber-900"
                              : m.isCreator || m.accessLevel === "SUPER_ADMIN"
                                ? "bg-[#0B1F3A] text-amber-300"
                                : m.accessLevel === "VC_REGISTRAR"
                                  ? "bg-blue-100 text-blue-900"
                                  : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {roleTag}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        <span className="font-medium text-slate-800">
                          {m.email}
                        </span>{" "}
                        · {m.designation}
                      </p>
                      {(m.phone || m.address) && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          {m.phone && <span>Contact: {m.phone}</span>}
                          {m.phone && m.address && <span> · </span>}
                          {m.address && <span>Address: {m.address}</span>}
                        </p>
                      )}
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {pills.map((pill) => (
                          <span
                            key={pill}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {pill}
                          </span>
                        ))}
                        <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                          {scopeLabel}
                        </span>
                      </div>
                    </div>

                    {(canManageRoles || canManageMembers) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmRemoveId(null);
                            if (isEditing) {
                              setEditingMemberId(null);
                            } else {
                              startEditMember(m);
                            }
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {isEditing ? "Cancel" : "Change Role / Access"}
                        </button>
                        {!m.isCreator &&
                          (confirmRemoveId === m.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={removingMemberId === m.id}
                                onClick={() => handleRemoveMember(m)}
                                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {removingMemberId === m.id
                                  ? "Removing..."
                                  : "Confirm Remove"}
                              </button>
                              <button
                                type="button"
                                disabled={removingMemberId === m.id}
                                onClick={() => setConfirmRemoveId(null)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(m.id)}
                              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              Remove
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
                      {roles.length > 0 && (
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            Role
                          </label>
                          <select
                            value={memberRoleId}
                            onChange={(e) => {
                              const nextId = Number(e.target.value);
                              setMemberRoleId(nextId);
                              const nextRole = roles.find(
                                (r) => r.id === nextId,
                              );
                              if (nextRole && !memberExtraAccess) {
                                setMemberAccessLevel(nextRole.accessLevel);
                                setMemberPerms(
                                  nextRole.accessLevel === "VC_REGISTRAR"
                                    ? FULL_PERMS_MATRIX
                                    : nextRole.permissions ||
                                        DEFAULT_CUSTOM_PERMS_MATRIX,
                                );
                                setMemberScopeIds(
                                  nextRole.scopedDepartmentIds || [],
                                );
                              }
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:max-w-sm"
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
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                          <input
                            type="checkbox"
                            checked={memberExtraAccess}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setMemberExtraAccess(checked);
                              setMemberAccessLevel(selectedRole.accessLevel);
                              setMemberPerms(
                                selectedRole.accessLevel === "VC_REGISTRAR"
                                  ? FULL_PERMS_MATRIX
                                  : selectedRole.permissions ||
                                      DEFAULT_CUSTOM_PERMS_MATRIX,
                              );
                              setMemberScopeIds(
                                selectedRole.scopedDepartmentIds || [],
                              );
                            }}
                            className="accent-[#0B1F3A]"
                          />
                          <span>
                            Add extra access on top of this role (shows{" "}
                            <code>(custom)</code>)
                          </span>
                        </label>
                      )}

                      {(memberExtraAccess || !selectedRole) && (
                        <PermissionMatrixEditor
                          accessLevel={memberAccessLevel}
                          onAccessLevelChange={setMemberAccessLevel}
                          permissions={memberPerms}
                          onPermissionsChange={setMemberPerms}
                          departments={allDepartments}
                          scopedDepartmentIds={memberScopeIds}
                          onScopedDepartmentIdsChange={setMemberScopeIds}
                        />
                      )}

                      <button
                        type="button"
                        disabled={savingUpdate}
                        onClick={() => handleSaveMemberUpdate(m.id)}
                        className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                      >
                        {savingUpdate ? "Saving..." : "Save Member Role"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* DIVISION 2: SEND INVITES */}
      {division === "SEND_INVITES" && (
        <div className="mt-5 space-y-6">
          {canManageMembers ? (
            roles.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-900">
                <p className="font-bold">Create a role before sending invites</p>
                <p className="mt-1 text-amber-800">
                  Every member invitation requires attaching an institute role.
                </p>
                <button
                  type="button"
                  onClick={onNavigateToRoles}
                  className="mt-3 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c]"
                >
                  Go to Roles &amp; Access →
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSendInvite}
                className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Member Email
                    </label>
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="member@institute.edu"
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
                      placeholder="e.g. HOD Computer Science, ISA"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Attach Role (Required)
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
                    onChange={(e) =>
                      handleSelectInviteRole(Number(e.target.value))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} (
                        {r.accessLevel === "VC_REGISTRAR"
                          ? "Full Access"
                          : "Configured Role"}
                        )
                      </option>
                    ))}
                  </select>

                  {selectedInviteRole && (
                    <div className="mt-2 flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-2.5">
                      {getPermissionPills(
                        selectedInviteRole.accessLevel,
                        selectedInviteRole.permissions,
                      ).map((pill) => (
                        <span
                          key={pill}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                        >
                          {pill}
                        </span>
                      ))}
                      <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-800">
                        {getScopeSummary(
                          selectedInviteRole.accessLevel,
                          selectedInviteRole.scopedDepartmentIds,
                          allDepartments,
                        )}
                      </span>
                    </div>
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                  <input
                    type="checkbox"
                    checked={addExtraAccess}
                    onChange={(e) => handleToggleInviteExtra(e.target.checked)}
                    className="accent-[#0B1F3A]"
                  />
                  <span>
                    Add extra access on top of selected role (tags user role as{" "}
                    <code>(custom)</code>)
                  </span>
                </label>

                {addExtraAccess && (
                  <PermissionMatrixEditor
                    accessLevel={inviteAccessLevel}
                    onAccessLevelChange={setInviteAccessLevel}
                    permissions={invitePermissions}
                    onPermissionsChange={setInvitePermissions}
                    departments={allDepartments}
                    scopedDepartmentIds={inviteScopedDeptIds}
                    onScopedDepartmentIdsChange={setInviteScopedDeptIds}
                  />
                )}

                <button
                  type="submit"
                  disabled={sendingInvite}
                  className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                >
                  {sendingInvite ? "Sending Invite..." : "Send Member Invite"}
                </button>
              </form>
            )
          ) : (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
              You have view-only access for Member Invitations.
            </p>
          )}

          {/* Sent Invitations History */}
          <div>
            <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Sent Invitations ({invitations.length})
            </p>
            {invitations.length === 0 ? (
              <p className="py-4 text-xs text-slate-400">
                No invitations sent yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {invitations.map((inv) => {
                  const isEditing = editingInviteId === inv.id;
                  const roleTag = formatMemberRoleTag({
                    roleName: inv.roleName,
                    accessLevel: inv.accessLevel,
                    hasCustomAccess: inv.hasCustomAccess,
                  });
                  const selectedInvRole =
                    roles.find((r) => r.id === invRoleId) ?? null;

                  return (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-800">
                            {inv.invitedEmail}
                          </span>
                          <span className="text-slate-500">
                            · {inv.designation}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              inv.hasCustomAccess
                                ? "border border-amber-300 bg-amber-100 text-amber-900"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {roleTag}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {inv.status === "PENDING" &&
                            (canManageRoles || canManageMembers) && (
                              <button
                                type="button"
                                onClick={() =>
                                  isEditing
                                    ? setEditingInviteId(null)
                                    : startEditInvite(inv)
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                {isEditing
                                  ? "Cancel"
                                  : "Configure Role / Access"}
                              </button>
                            )}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              inv.status === "ACCEPTED"
                                ? "bg-emerald-50 text-emerald-700"
                                : inv.status === "REJECTED"
                                  ? "bg-red-50 text-red-700"
                                  : inv.status === "REMOVED"
                                    ? "bg-slate-100 text-slate-600"
                                    : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                          {roles.length > 0 && (
                            <div>
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                Attached Role
                              </label>
                              <select
                                value={invRoleId}
                                onChange={(e) => {
                                  const nextId = Number(e.target.value);
                                  setInvRoleId(nextId);
                                  const r = roles.find(
                                    (item) => item.id === nextId,
                                  );
                                  if (r && !invExtraAccess) {
                                    setInvAccessLevel(r.accessLevel);
                                    setInvPerms(
                                      r.accessLevel === "VC_REGISTRAR"
                                        ? FULL_PERMS_MATRIX
                                        : r.permissions ||
                                            DEFAULT_CUSTOM_PERMS_MATRIX,
                                    );
                                    setInvScopeIds(
                                      r.scopedDepartmentIds || [],
                                    );
                                  }
                                }}
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:max-w-sm"
                              >
                                {roles.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {selectedInvRole && (
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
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
                                      "VC_REGISTRAR"
                                      ? FULL_PERMS_MATRIX
                                      : selectedInvRole.permissions ||
                                          DEFAULT_CUSTOM_PERMS_MATRIX,
                                  );
                                  setInvScopeIds(
                                    selectedInvRole.scopedDepartmentIds || [],
                                  );
                                }}
                                className="accent-[#0B1F3A]"
                              />
                              <span>
                                Add extra access on top of this role (shows{" "}
                                <code>(custom)</code>)
                              </span>
                            </label>
                          )}

                          {(invExtraAccess || !selectedInvRole) && (
                            <PermissionMatrixEditor
                              accessLevel={invAccessLevel}
                              onAccessLevelChange={setInvAccessLevel}
                              permissions={invPerms}
                              onPermissionsChange={setInvPerms}
                              departments={allDepartments}
                              scopedDepartmentIds={invScopeIds}
                              onScopedDepartmentIdsChange={setInvScopeIds}
                            />
                          )}

                          <button
                            type="button"
                            disabled={savingUpdate}
                            onClick={() => handleSaveInviteUpdate(inv.id)}
                            className="rounded-lg bg-[#0B1F3A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                          >
                            {savingUpdate
                              ? "Saving..."
                              : "Save Invite Access"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
