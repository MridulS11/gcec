"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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

export interface JoinRequestRecord {
  id: number;
  instituteId: number;
  applicantEmail: string;
  applicantName: string;
  status: string;
  assignedDepartmentId: number | null;
  assignedDepartmentName?: string | null;
  assignedRoleId: number | null;
  assignedRoleName: string | null;
  respondedByEmail?: string | null;
  respondedAt?: string | null;
  createdAt: string;
}

export function InstituteMembersSection({
  members,
  invitations,
  joinRequests,
  roles,
  allDepartments,
  canManageMembers,
  canManageRoles,
  isSuperAdmin = false,
  onReload,
  onError,
  onNavigateToRoles,
  division: controlledDivision,
  onDivisionChange,
}: {
  members: MemberRecord[];
  invitations: InvitationRecord[];
  joinRequests: JoinRequestRecord[];
  roles: RoleRecord[];
  allDepartments: DeptScopeItem[];
  canManageMembers: boolean;
  canManageRoles: boolean;
  isSuperAdmin?: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
  onNavigateToRoles: () => void;
  division?: "VIEW_MEMBERS" | "SEND_INVITES" | "REQUESTS";
  onDivisionChange?: (div: "VIEW_MEMBERS" | "SEND_INVITES" | "REQUESTS") => void;
}) {
  const [localDivision, setLocalDivision] = useState<
    "VIEW_MEMBERS" | "SEND_INVITES" | "REQUESTS"
  >("VIEW_MEMBERS");
  const [confirmTransferMember, setConfirmTransferMember] =
    useState<MemberRecord | null>(null);
  const [transferringSuperAdmin, setTransferringSuperAdmin] = useState(false);

  async function handleTransferSuperAdmin(target: MemberRecord) {
    setTransferringSuperAdmin(true);
    onError(null);
    try {
      const res = await fetch("/api/institute/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TRANSFER_SUPER_ADMIN",
          targetMemberId: target.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Unable to transfer Super-Admin privileges.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setConfirmTransferMember(null);
      showSnackbar(
        `Super-Admin privileges transferred to ${target.fullName || target.email}.`,
      );
      await onReload();
    } catch {
      const msg = "Network error while transferring Super-Admin privileges.";
      onError(msg);
      showSnackbar(msg, "error");
    } finally {
      setTransferringSuperAdmin(false);
    }
  }
  const division = controlledDivision ?? localDivision;
  const setDivision = (div: "VIEW_MEMBERS" | "SEND_INVITES" | "REQUESTS") => {
    setLocalDivision(div);
    onDivisionChange?.(div);
  };

  // Members Search & Filter state (Division 1)
  const [memberSearch, setMemberSearch] = useState("");
  const debouncedMemberSearch = useDebouncedValue(memberSearch, 250);
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");
  const [memberPage, setMemberPage] = useState(1);
  const [memberPageSize, setMemberPageSize] = useState(10);
  const [pagedMembers, setPagedMembers] = useState<MemberRecord[]>(members);
  const [memberPagination, setMemberPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, members.length),
  );

  // Send Invite state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteSearch, setInviteSearch] = useState("");
  const debouncedInviteSearch = useDebouncedValue(inviteSearch, 250);
  const [invitePage, setInvitePage] = useState(1);
  const [invitePageSize, setInvitePageSize] = useState(10);
  const [pagedInvitations, setPagedInvitations] =
    useState<InvitationRecord[]>(invitations);
  const [invitePagination, setInvitePagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, invitations.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);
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
  const [confirmRemoveMember, setConfirmRemoveMember] =
    useState<MemberRecord | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<number | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Joining Requests state (Division 3)
  const [requestSearch, setRequestSearch] = useState("");
  const debouncedRequestSearch = useDebouncedValue(requestSearch, 250);
  const [requestPage, setRequestPage] = useState(1);
  const [requestPageSize, setRequestPageSize] = useState(10);
  const [pagedRequests, setPagedRequests] =
    useState<JoinRequestRecord[]>(joinRequests);
  const [requestPagination, setRequestPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, joinRequests.length),
  );
  const [acceptModalReq, setAcceptModalReq] =
    useState<JoinRequestRecord | null>(null);
  const [acceptDeptId, setAcceptDeptId] = useState<number>(0);
  const [acceptRoleId, setAcceptRoleId] = useState<number>(0);
  const [acceptDesignation, setAcceptDesignation] = useState<string>("");
  const [processingRequestId, setProcessingRequestId] = useState<number | null>(
    null,
  );

  const effectiveInviteRoleId =
    selectedRoleId && roles.some((r) => r.id === selectedRoleId)
      ? selectedRoleId
      : (roles[0]?.id ?? 0);
  const selectedInviteRole =
    roles.find((r) => r.id === effectiveInviteRoleId) ?? null;

  const pendingInvites = invitations.filter((inv) => inv.status === "PENDING");
  const pendingJoinRequests = joinRequests.filter(
    (req) => req.status === "PENDING",
  );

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

  const fetchMembers = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(memberPage),
        pageSize: String(memberPageSize),
      });
      if (debouncedMemberSearch.trim()) {
        params.set("q", debouncedMemberSearch.trim());
      }
      if (roleFilter !== "ALL") params.set("roleId", roleFilter);
      if (departmentFilter !== "ALL") {
        params.set("departmentId", departmentFilter);
      }
      const res = await fetch(`/api/institute/members?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedMembers(data.members || []);
        if (data.pagination) setMemberPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [
    memberPage,
    memberPageSize,
    debouncedMemberSearch,
    roleFilter,
    departmentFilter,
  ]);

  const fetchInvitations = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(invitePage),
        pageSize: String(invitePageSize),
      });
      if (debouncedInviteSearch.trim()) {
        params.set("q", debouncedInviteSearch.trim());
      }
      const res = await fetch(
        `/api/institute/invitations?${params.toString()}`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (res.ok) {
        setPagedInvitations(data.invitations || []);
        if (data.pagination) setInvitePagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [invitePage, invitePageSize, debouncedInviteSearch]);

  const fetchJoinRequests = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(requestPage),
        pageSize: String(requestPageSize),
      });
      if (debouncedRequestSearch.trim()) {
        params.set("q", debouncedRequestSearch.trim());
      }
      const res = await fetch(
        `/api/institute/join-requests?${params.toString()}`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (res.ok) {
        setPagedRequests(data.requests || []);
        if (data.pagination) setRequestPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [requestPage, requestPageSize, debouncedRequestSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchMembers();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchMembers]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchInvitations();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchInvitations]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchJoinRequests();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchJoinRequests]);

  const refreshAllMembersAndInvites = useCallback(async () => {
    await Promise.all([
      fetchMembers(),
      fetchInvitations(),
      fetchJoinRequests(),
      onReload(),
    ]);
  }, [fetchMembers, fetchInvitations, fetchJoinRequests, onReload]);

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
      setShowInviteModal(false);
      await refreshAllMembersAndInvites();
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
      await refreshAllMembersAndInvites();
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
      await refreshAllMembersAndInvites();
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
      setConfirmRemoveMember(null);
      if (editingMemberId === m.id) setEditingMemberId(null);
      const removedMsg = `Removed ${m.fullName || m.email} from the institute.`;
      setActionSuccess(removedMsg);
      showSnackbar(removedMsg);
      await refreshAllMembersAndInvites();
    } finally {
      setRemovingMemberId(null);
    }
  }

  function openAcceptRequestModal(reqRow: JoinRequestRecord) {
    onError(null);
    setActionSuccess(null);
    setAcceptModalReq(reqRow);
    const defaultDeptId = allDepartments[0]?.id ?? 0;
    const defaultRole = roles[0] ?? null;
    setAcceptDeptId(defaultDeptId);
    setAcceptRoleId(defaultRole?.id ?? 0);
    setAcceptDesignation(defaultRole?.name ?? "Institute Staff");
  }

  async function handleAcceptJoinRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!acceptModalReq) return;
    onError(null);
    setActionSuccess(null);
    if (!acceptDeptId || !acceptRoleId) {
      onError("Please select both a department and a role before accepting.");
      return;
    }

    setProcessingRequestId(acceptModalReq.id);
    try {
      const res = await fetch("/api/institute/join-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: acceptModalReq.id,
          action: "ACCEPT",
          departmentId: acceptDeptId,
          roleId: acceptRoleId,
          designation: acceptDesignation.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to accept joining request.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Accepted ${acceptModalReq.applicantName} (${data.memberCode || "Member added"}).`;
      setAcceptModalReq(null);
      setActionSuccess(msg);
      showSnackbar(msg);
      await refreshAllMembersAndInvites();
    } finally {
      setProcessingRequestId(null);
    }
  }

  async function handleRejectJoinRequest(reqRow: JoinRequestRecord) {
    onError(null);
    setActionSuccess(null);
    setProcessingRequestId(reqRow.id);
    try {
      const res = await fetch("/api/institute/join-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: reqRow.id,
          action: "REJECT",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to reject joining request.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Rejected joining request from ${reqRow.applicantName}.`;
      setActionSuccess(msg);
      showSnackbar(msg, "info");
      await refreshAllMembersAndInvites();
    } finally {
      setProcessingRequestId(null);
    }
  }

  return (
    <div className="ui-section p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-brand">
            Members &amp; Invites
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            View active institute members or send role-based invitations with
            optional custom access.
          </p>
        </div>

        {/* 3 Clear Divisions */}
        <div
          role="tablist"
          aria-label="Members and Invites Divisions"
          className="ui-tabs inline-flex flex-wrap"
        >
          <button
            type="button"
            role="tab"
            aria-selected={division === "VIEW_MEMBERS"}
            onClick={() => setDivision("VIEW_MEMBERS")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              division === "VIEW_MEMBERS"
                ? "bg-brand text-white shadow-2xs"
                : "text-slate-600 hover:text-brand"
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
                ? "bg-brand text-white shadow-2xs"
                : "text-slate-600 hover:text-brand"
            }`}
          >
            Send Invites ({pendingInvites.length} pending)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={division === "REQUESTS"}
            onClick={() => setDivision("REQUESTS")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              division === "REQUESTS"
                ? "bg-brand text-white shadow-2xs"
                : "text-slate-600 hover:text-brand"
            }`}
          >
            Requests ({pendingJoinRequests.length} pending)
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
                <label htmlFor="field-institutememberssection-763" className="mb-1 block text-xs font-bold text-slate-500">
                  Search Members
                </label>
                <input id="field-institutememberssection-763"
                  type="search"
                  value={memberSearch}
                  onChange={(e) => {
                    setMemberSearch(e.target.value);
                    setMemberPage(1);
                  }}
                  placeholder="Search by name, email ID, contact number, or Member ID..."
                  className="w-full rounded-lg border border-blue-300/90 bg-blue-50/40 px-3 py-2 text-xs font-medium text-slate-900 shadow-2xs transition-colors placeholder:text-slate-500 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-900"
                />
              </div>

              <div>
                <label htmlFor="field-institutememberssection-779" className="mb-1 block text-xs font-bold text-slate-500">
                  Filter by Department
                </label>
                <select id="field-institutememberssection-779"
                  value={departmentFilter}
                  onChange={(e) => {
                    setDepartmentFilter(e.target.value);
                    setMemberPage(1);
                  }}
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
                <label htmlFor="field-institutememberssection-811" className="mb-1 block text-xs font-bold text-slate-500">
                  Filter by Role
                </label>
                <select id="field-institutememberssection-811"
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setMemberPage(1);
                  }}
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

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Showing {pagedMembers.length} of {memberPagination.total} member
                {memberPagination.total === 1 ? "" : "s"}
              </span>
              {hasActiveMemberFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setMemberSearch("");
                    setRoleFilter("ALL");
                    setDepartmentFilter("ALL");
                    setMemberPage(1);
                  }}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          <DataListContainer minWidthClass="min-w-[820px]">
            <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.2fr)_minmax(190px,1.7fr)_130px_190px]">
              <DataListHeaderCell label="Member" sortable />
              <DataListHeaderCell label="Designation" sortable />
              <DataListHeaderCell label="Role & Scope" sortable />
              <DataListHeaderCell label="Status" sortable />
              <DataListHeaderCell label="Actions" alignRight />
            </DataListHeader>

            {pagedMembers.length === 0 ? (
              <DataListEmpty
                message={
                  !hasActiveMemberFilters
                    ? "No institute members found yet."
                    : "No members match the selected search or filters."
                }
              />
            ) : (
              <DataListBody>
                {pagedMembers.map((m) => {
                  const isEditing = editingMemberId === m.id;
                  const roleTag = formatMemberRoleTag({
                    roleName: m.roleName,
                    accessLevel: m.accessLevel,
                    isCreator: m.isCreator,
                    hasCustomAccess: m.hasCustomAccess,
                  });
                  const pills = getPermissionPills(
                    m.accessLevel,
                    m.permissions,
                  );
                  const scopeLabel = getScopeSummary(
                    m.accessLevel,
                    m.scopedDepartmentIds,
                    allDepartments,
                  );
                  const selectedRole =
                    roles.find((r) => r.id === memberRoleId) ?? null;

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
                                  value={memberRoleId}
                                  onChange={(e) => {
                                    const nextId = Number(e.target.value);
                                    setMemberRoleId(nextId);
                                    const nextRole = roles.find(
                                      (r) => r.id === nextId,
                                    );
                                    if (nextRole && !memberExtraAccess) {
                                      setMemberAccessLevel(
                                        nextRole.accessLevel,
                                      );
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
                                  checked={memberExtraAccess}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setMemberExtraAccess(checked);
                                    setMemberAccessLevel(
                                      selectedRole.accessLevel,
                                    );
                                    setMemberPerms(
                                      selectedRole.accessLevel ===
                                        "VC_REGISTRAR"
                                        ? FULL_PERMS_MATRIX
                                        : selectedRole.permissions ||
                                            DEFAULT_CUSTOM_PERMS_MATRIX,
                                    );
                                    setMemberScopeIds(
                                      selectedRole.scopedDepartmentIds || [],
                                    );
                                  }}
                                  className="accent-brand"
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
                              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                            >
                              {savingUpdate ? "Saving..." : "Save Member Role"}
                            </button>
                          </div>
                        ) : undefined
                      }
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {m.photoUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={m.photoUrl}
                            alt={m.fullName || m.email}
                            className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover"
                          />
                        ) : null}
                        <DataListCell
                          primary={m.fullName || m.email}
                          secondary={`${m.memberCode ? `${m.memberCode} · ` : ""}${m.email}`}
                        />
                      </div>
                      <DataListCell
                        primary={m.designation}
                        secondary={
                          m.phone ? maskPhone(m.phone) : m.address || "Institute Member"
                        }
                      />
                      <DataListCell
                        primary={roleTag}
                        secondary={`${pills.slice(0, 2).join(", ")}${pills.length > 2 ? ` +${pills.length - 2}` : ""} · ${scopeLabel}`}
                      />
                      <div>
                        <DataListStatusBadge
                          tone={
                            m.accessLevel === "SUPER_ADMIN"
                              ? "info"
                              : m.hasCustomAccess
                                ? "warning"
                                : "success"
                          }
                          label={
                            m.accessLevel === "SUPER_ADMIN"
                              ? "Super-Admin"
                              : m.hasCustomAccess
                                ? "Custom"
                                : "Active"
                          }
                        />
                      </div>
                      <DataListActionsMenu
                        items={
                          canManageRoles || canManageMembers || isSuperAdmin
                            ? [
                                {
                                  label: isEditing ? "Cancel" : "Access",
                                  hidden:
                                    (!canManageRoles && !canManageMembers) ||
                                    m.accessLevel === "SUPER_ADMIN",
                                  onClick: () => {
                                    setConfirmRemoveMember(null);
                                    if (isEditing) {
                                      setEditingMemberId(null);
                                    } else {
                                      startEditMember(m);
                                    }
                                  },
                                },
                                {
                                  label: "Transfer Super-Admin",
                                  hidden:
                                    !isSuperAdmin ||
                                    m.accessLevel === "SUPER_ADMIN",
                                  disabled: transferringSuperAdmin,
                                  onClick: () => setConfirmTransferMember(m),
                                },
                                {
                                  label: "Remove",
                                  tone: "danger",
                                  disabled: removingMemberId === m.id,
                                  hidden:
                                    (!canManageRoles && !canManageMembers) ||
                                    m.accessLevel === "SUPER_ADMIN",
                                  onClick: () => setConfirmRemoveMember(m),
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
            pagination={memberPagination}
            onPageChange={setMemberPage}
            onPageSizeChange={(size) => {
              setMemberPageSize(size);
              setMemberPage(1);
            }}
            loading={fetchingPage}
          />
        </div>
      )}

      {/* DIVISION 2: SEND INVITES */}
      {division === "SEND_INVITES" && (
        <div className="mt-5 space-y-5">
          <div className="ui-head flex flex-wrap items-center gap-3">
            <p className="text-xs font-bold text-slate-400">
              Sent Invitations ({invitePagination.total})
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
              {canManageMembers && (
                <button
                  type="button"
                  onClick={() => {
                    onError(null);
                    setShowInviteModal(true);
                  }}
                  className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  + Send Member Invite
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
                    ? "No invitations sent yet."
                    : "No invitations match your search."
                }
              />
            ) : (
              <DataListBody>
                {pagedInvitations.map((inv) => {
                    const isEditing = editingInviteId === inv.id;
                    const roleTag = formatMemberRoleTag({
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
                              {roles.length > 0 && (
                                <div>
                                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                                    Attached Role
                                  </label>
                                  <select aria-label="Attached Role"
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
                                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:max-w-sm dark:border-slate-700 dark:bg-slate-900"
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
                                          "VC_REGISTRAR"
                                          ? FULL_PERMS_MATRIX
                                          : selectedInvRole.permissions ||
                                              DEFAULT_CUSTOM_PERMS_MATRIX,
                                      );
                                      setInvScopeIds(
                                        selectedInvRole.scopedDepartmentIds ||
                                          [],
                                      );
                                    }}
                                    className="accent-brand"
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
                                className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600"
                              >
                                {savingUpdate
                                  ? "Saving..."
                                  : "Save Invite Access"}
                              </button>
                            </div>
                          ) : undefined
                        }
                      >
                        <DataListCell
                          primary={inv.invitedEmail}
                          secondary="Institute Invitation"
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
                            (canManageRoles || canManageMembers)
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

      {/* DIVISION 3: JOINING REQUESTS */}
      {division === "REQUESTS" && (
        <div className="mt-5 space-y-5">
          <div className="ui-head flex flex-wrap items-center gap-3">
            <p className="text-xs font-bold text-slate-400">
              Joining Requests ({requestPagination.total})
            </p>
            <DataListSearchInput
              value={requestSearch}
              onChange={(next) => {
                setRequestSearch(next);
                setRequestPage(1);
              }}
              placeholder="Search requests by name, email, or status..."
            />
          </div>

          <DataListContainer minWidthClass="min-w-[760px]">
            <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(130px,1.1fr)_minmax(170px,1.5fr)_120px_190px]">
              <DataListHeaderCell label="Applicant" sortable />
              <DataListHeaderCell label="Submitted" sortable />
              <DataListHeaderCell label="Dept & Role Assignment" sortable />
              <DataListHeaderCell label="Status" sortable />
              <DataListHeaderCell label="Actions" alignRight />
            </DataListHeader>

            {pagedRequests.length === 0 ? (
              <DataListEmpty
                message={
                  !debouncedRequestSearch.trim()
                    ? "No joining requests received yet."
                    : "No joining requests match your search."
                }
              />
            ) : (
              <DataListBody>
                {pagedRequests.map((reqRow) => (
                  <DataListRow
                    key={reqRow.id}
                    columnsClass="grid-cols-[minmax(190px,2fr)_minmax(130px,1.1fr)_minmax(170px,1.5fr)_120px_190px]"
                  >
                    <DataListCell
                      primary={reqRow.applicantName}
                      secondary={reqRow.applicantEmail}
                    />
                    <DataListCell
                      primary={new Date(reqRow.createdAt).toLocaleDateString()}
                      secondary={new Date(reqRow.createdAt).toLocaleTimeString(
                        [],
                        { hour: "2-digit", minute: "2-digit" },
                      )}
                    />
                    <DataListCell
                      primary={
                        reqRow.assignedDepartmentName ||
                        (reqRow.status === "PENDING"
                          ? "Awaiting selection"
                          : "—")
                      }
                      secondary={
                        reqRow.assignedRoleName ||
                        (reqRow.status === "PENDING"
                          ? "Department & Role required"
                          : undefined)
                      }
                    />
                    <div>
                      <DataListStatusBadge
                        tone={
                          reqRow.status === "ACCEPTED"
                            ? "success"
                            : reqRow.status === "REJECTED" ||
                                reqRow.status === "WITHDRAWN"
                              ? "danger"
                              : "warning"
                        }
                        label={reqRow.status}
                      />
                    </div>
                    <DataListActionsMenu
                      emptyLabel="—"
                      items={
                        reqRow.status === "PENDING" && canManageMembers
                          ? [
                              {
                                label: "Accept",
                                tone: "primary",
                                disabled: processingRequestId === reqRow.id,
                                onClick: () => openAcceptRequestModal(reqRow),
                              },
                              {
                                label: "Reject",
                                tone: "danger",
                                disabled: processingRequestId === reqRow.id,
                                onClick: () =>
                                  void handleRejectJoinRequest(reqRow),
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
            pagination={requestPagination}
            onPageChange={setRequestPage}
            onPageSizeChange={(size) => {
              setRequestPageSize(size);
              setRequestPage(1);
            }}
            loading={fetchingPage}
          />
        </div>
      )}

      {/* Accept Joining Request Modal (Mandatory Department & Role Selection) */}
      <ActionModal
        open={acceptModalReq !== null && canManageMembers}
        title="Accept Joining Request"
        subtitle={
          acceptModalReq
            ? `Assign a department and role to ${acceptModalReq.applicantName} (${acceptModalReq.applicantEmail}) before adding them.`
            : undefined
        }
        maxWidthClass="max-w-lg"
        onClose={() => setAcceptModalReq(null)}
      >
        {allDepartments.length === 0 || roles.length === 0 ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-bold">Department &amp; Role required</p>
            <p>
              {allDepartments.length === 0
                ? "Please create at least one department under Departments before accepting a joining request."
                : "Please create at least one role under Roles & Access before accepting a joining request."}
            </p>
            {roles.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setAcceptModalReq(null);
                  onNavigateToRoles();
                }}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
              >
                Go to Roles &amp; Access →
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={handleAcceptJoinRequest} className="space-y-4">
            <div>
              <label htmlFor="field-institutememberssection-1475" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Select Department (Required)
              </label>
              <select id="field-institutememberssection-1475"
                required
                value={acceptDeptId}
                onChange={(e) => setAcceptDeptId(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value={0} disabled>
                  Select a department...
                </option>
                {parentDepartments.map((parent) => {
                  const children = subDeptsByParent.get(parent.id) ?? [];
                  return [
                    <option key={`accept-dept-${parent.id}`} value={parent.id}>
                      {parent.name} ({parent.code})
                    </option>,
                    ...children.map((sub) => (
                      <option key={`accept-dept-${sub.id}`} value={sub.id}>
                        ↳ {sub.name} ({sub.code})
                      </option>
                    )),
                  ];
                })}
              </select>
            </div>

            <div>
              <label htmlFor="field-institutememberssection-1504" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Select Role (Required)
              </label>
              <select id="field-institutememberssection-1504"
                required
                value={acceptRoleId}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setAcceptRoleId(nextId);
                  const nextRole = roles.find((r) => r.id === nextId);
                  if (nextRole) {
                    setAcceptDesignation(nextRole.name);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value={0} disabled>
                  Select a role...
                </option>
                {roles.map((r) => (
                  <option key={`accept-role-${r.id}`} value={r.id}>
                    {r.name} (
                    {r.accessLevel === "VC_REGISTRAR"
                      ? "Full Access"
                      : "Configured Role"}
                    )
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="field-institutememberssection-1536" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Designation
              </label>
              <input id="field-institutememberssection-1536"
                type="text"
                required
                value={acceptDesignation}
                onChange={(e) => setAcceptDesignation(e.target.value)}
                placeholder="e.g. Assistant Professor, Admissions Officer"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAcceptModalReq(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !acceptDeptId ||
                  !acceptRoleId ||
                  processingRequestId !== null
                }
                className="rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {processingRequestId !== null
                  ? "Accepting..."
                  : "Accept & Add Member"}
              </button>
            </div>
          </form>
        )}
      </ActionModal>

      {/* Send Member Invite Modal */}
      <ActionModal
        open={showInviteModal && canManageMembers}
        title="Invite Institute Member"
        subtitle="Send a role-based invitation to join your institute workspace."
        maxWidthClass="max-w-2xl"
        onClose={() => setShowInviteModal(false)}
      >
        {roles.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-bold">Create a role before sending invites</p>
            <p className="mt-1 opacity-90">
              Every member invitation requires attaching an institute role.
            </p>
            <button
              type="button"
              onClick={() => {
                setShowInviteModal(false);
                onNavigateToRoles();
              }}
              className="mt-3 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
            >
              Go to Roles &amp; Access →
            </button>
          </div>
        ) : (
          <form onSubmit={handleSendInvite} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="field-institutememberssection-1604" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Member Email
                </label>
                <input id="field-institutememberssection-1604"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="member@institute.edu"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label htmlFor="field-institutememberssection-1617" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Designation
                </label>
                <input id="field-institutememberssection-1617"
                  type="text"
                  required
                  value={inviteDesignation}
                  onChange={(e) => setInviteDesignation(e.target.value)}
                  placeholder="e.g. HOD Computer Science, ISA"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Attach Role (Required)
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
                onChange={(e) =>
                  handleSelectInviteRole(Number(e.target.value))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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
                <div className="mt-2 flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                  {getPermissionPills(
                    selectedInviteRole.accessLevel,
                    selectedInviteRole.permissions,
                  ).map((pill) => (
                    <span
                      key={pill}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {pill}
                    </span>
                  ))}
                  <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                    {getScopeSummary(
                      selectedInviteRole.accessLevel,
                      selectedInviteRole.scopedDepartmentIds,
                      allDepartments,
                    )}
                  </span>
                </div>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
              <input
                type="checkbox"
                checked={addExtraAccess}
                onChange={(e) => handleToggleInviteExtra(e.target.checked)}
                className="accent-brand"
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
                {sendingInvite ? "Sending Invite..." : "Send Member Invite"}
              </button>
            </div>
          </form>
        )}
      </ActionModal>

      <ConfirmDeleteModal
        open={confirmRemoveMember !== null}
        title="Remove Institute Member"
        itemName={
          confirmRemoveMember
            ? `${confirmRemoveMember.fullName || confirmRemoveMember.email} (${confirmRemoveMember.email})`
            : ""
        }
        warningMessage="Removing this member revokes their institute access immediately."
        busy={removingMemberId !== null}
        confirmLabel="Remove Member"
        onCancel={() => setConfirmRemoveMember(null)}
        onConfirm={() => {
          if (confirmRemoveMember) void handleRemoveMember(confirmRemoveMember);
        }}
      />

      <ActionModal
        open={confirmTransferMember !== null}
        title="Transfer Institute Super-Admin"
        subtitle="Super-Admin privileges are exclusive to a single user and can only be transferred."
        maxWidthClass="max-w-lg"
        onClose={() => {
          if (!transferringSuperAdmin) setConfirmTransferMember(null);
        }}
      >
        {confirmTransferMember && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              You are about to transfer exclusive{" "}
              <strong>Institute Super-Admin</strong> privileges to{" "}
              <strong>
                {confirmTransferMember.fullName || confirmTransferMember.email}
              </strong>{" "}
              ({confirmTransferMember.email}). Your account will automatically
              be changed to <strong>VC / Registrar</strong>.
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={transferringSuperAdmin}
                onClick={() => setConfirmTransferMember(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={transferringSuperAdmin}
                onClick={() => void handleTransferSuperAdmin(confirmTransferMember)}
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
