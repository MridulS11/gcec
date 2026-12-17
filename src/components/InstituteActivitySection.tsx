"use client";

import { useMemo, useState } from "react";
import type { DeptScopeItem } from "./PermissionMatrixEditor";

export interface ActivityRecord {
  id: number;
  actorEmail: string;
  actorName: string | null;
  actorMemberCode: string | null;
  action: string;
  entityType: string;
  entityLabel: string;
  departmentId: number | null;
  details: string | null;
  createdAt: string;
}

const ACTION_BADGE_STYLES: Record<string, string> = {
  DEPARTMENT_CREATED: "bg-blue-50 text-blue-800 border-blue-200",
  SUB_DEPARTMENTS_ADDED: "bg-blue-50 text-blue-800 border-blue-200",
  COURSE_CREATED: "bg-indigo-50 text-indigo-800 border-indigo-200",
  COURSE_UPDATED: "bg-indigo-50 text-indigo-800 border-indigo-200",
  SUBJECT_ADDED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  SUBJECT_REMOVED: "bg-red-50 text-red-700 border-red-200",
  INVITE_SENT: "bg-amber-50 text-amber-900 border-amber-200",
  INVITE_ACCEPTED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  INVITE_REJECTED: "bg-red-50 text-red-700 border-red-200",
  INVITE_ROLE_UPDATED: "bg-amber-50 text-amber-900 border-amber-200",
  ROLE_CREATED: "bg-slate-100 text-[#0B1F3A] border-slate-300",
  ROLE_UPDATED: "bg-slate-100 text-[#0B1F3A] border-slate-300",
  ROLE_DELETED: "bg-red-50 text-red-700 border-red-200",
  MEMBER_ROLE_UPDATED: "bg-purple-50 text-purple-800 border-purple-200",
  MEMBER_REMOVED: "bg-red-50 text-red-700 border-red-200",
};

function formatActionLabel(action: string): string {
  return action
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}

function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function InstituteActivitySection({
  activities,
  departments,
  allDepartments,
  onRefresh,
}: {
  activities: ActivityRecord[];
  departments: DeptScopeItem[];
  allDepartments: DeptScopeItem[];
  onRefresh: () => Promise<void>;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [userFilter, setUserFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [refreshing, setRefreshing] = useState(false);

  const visibleDeptOptions = useMemo(() => {
    if (departments.length > 0) return departments;
    const seen = new Set<number>();
    const list: DeptScopeItem[] = [];
    for (const act of activities) {
      if (act.departmentId && !seen.has(act.departmentId)) {
        const match = allDepartments.find((d) => d.id === act.departmentId);
        if (match) {
          seen.add(match.id);
          list.push(match);
        }
      }
    }
    return list;
  }, [departments, activities, allDepartments]);

  const hasInstituteWideActivities = useMemo(
    () => activities.some((a) => a.departmentId === null),
    [activities],
  );

  const actorOptions = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string | null; memberCode: string | null }
    >();
    for (const act of activities) {
      const key = act.actorEmail.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          email: key,
          name: act.actorName,
          memberCode: act.actorMemberCode,
        });
      }
    }
    return Array.from(map.values());
  }, [activities]);

  function resolveDepartmentLabel(departmentId: number | null): string | null {
    if (!departmentId) return null;
    const dept = allDepartments.find((d) => d.id === departmentId);
    if (!dept) return null;
    if (!dept.parentDepartmentId) return `${dept.name} (${dept.code})`;
    const parent = allDepartments.find((p) => p.id === dept.parentDepartmentId);
    return parent
      ? `${parent.name} → ${dept.name} (${dept.code})`
      : `${dept.name} (${dept.code})`;
  }

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activities.filter((act) => {
      if (q) {
        const hay = [
          act.actorName || "",
          act.actorEmail,
          act.actorMemberCode || "",
          act.action,
          formatActionLabel(act.action),
          act.entityLabel,
          act.details || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (userFilter !== "ALL") {
        if (act.actorEmail.toLowerCase() !== userFilter) return false;
      }

      if (categoryFilter !== "ALL") {
        if (act.entityType !== categoryFilter) return false;
      }

      if (deptFilter !== "ALL") {
        if (deptFilter === "INSTITUTE_WIDE") {
          if (act.departmentId !== null) return false;
        } else {
          const targetId = Number(deptFilter);
          if (!act.departmentId) return false;
          if (act.departmentId !== targetId) {
            const actDept = allDepartments.find(
              (d) => d.id === act.departmentId,
            );
            if (actDept?.parentDepartmentId !== targetId) {
              return false;
            }
          }
        }
      }

      return true;
    });
  }, [
    activities,
    searchQuery,
    userFilter,
    categoryFilter,
    deptFilter,
    allDepartments,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    userFilter !== "ALL" ||
    deptFilter !== "ALL" ||
    categoryFilter !== "ALL";

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-[#0B1F3A]">Activity Log</h3>
          <p className="mt-1 text-xs text-slate-500">
            Audit trail of user actions across your institute, filtered to your
            permitted departments.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefresh}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50"
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {/* Filters */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Search Activity
            </label>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user, Member ID, action, item..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              User
            </label>
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">All Users</option>
              {actorOptions.map((u) => (
                <option key={u.email} value={u.email}>
                  {u.name ? `${u.name} (${u.email})` : u.email}
                </option>
              ))}
            </select>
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
              <option value="ALL">All Permitted Departments</option>
              {hasInstituteWideActivities && (
                <option value="INSTITUTE_WIDE">Institute-Wide</option>
              )}
              {visibleDeptOptions.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.parentDepartmentId ? `↳ ${d.name}` : d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">All Categories</option>
              <option value="DEPARTMENT">Department</option>
              <option value="COURSE">Course</option>
              <option value="SUBJECT">Subject</option>
              <option value="MEMBER">Member</option>
              <option value="INVITATION">Invitation</option>
              <option value="ROLE">Role</option>
            </select>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Showing {filteredActivities.length} of {activities.length} record
            {activities.length === 1 ? "" : "s"}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setUserFilter("ALL");
                setDeptFilter("ALL");
                setCategoryFilter("ALL");
              }}
              className="font-semibold text-blue-700 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Activity Feed */}
      <div className="mt-4 space-y-2.5">
        {filteredActivities.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
            {activities.length === 0
              ? "No activity recorded yet in your permitted departments."
              : "No activity records match the selected filters."}
          </p>
        ) : (
          filteredActivities.map((act) => {
            const deptLabel = resolveDepartmentLabel(act.departmentId);
            const badgeStyle =
              ACTION_BADGE_STYLES[act.action] ||
              "bg-slate-100 text-slate-700 border-slate-200";

            return (
              <div
                key={act.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${badgeStyle}`}
                    >
                      {formatActionLabel(act.action)}
                    </span>
                    <span className="font-bold text-[#0B1F3A]">
                      {act.entityLabel}
                    </span>
                    {deptLabel && (
                      <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                        {deptLabel}
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] font-medium text-slate-400">
                    {formatTimestamp(act.createdAt)}
                  </span>
                </div>

                {act.details && (
                  <p className="mt-1.5 text-xs text-slate-600">{act.details}</p>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">
                    {act.actorName || act.actorEmail}
                  </span>
                  <span>({act.actorEmail})</span>
                  {act.actorMemberCode && (
                    <span className="rounded bg-[#0B1F3A] px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      {act.actorMemberCode}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
