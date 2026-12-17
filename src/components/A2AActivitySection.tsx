"use client";

import { useMemo, useState } from "react";
import type { A2ADepartmentItem } from "./A2AStaffSection";

export interface A2AActivityRecord {
  id: number;
  actorEmail: string;
  actorName: string | null;
  actorStaffCode: string | null;
  action: string;
  entityType: string;
  entityLabel: string;
  departmentId: number | null;
  details: string | null;
  createdAt: string;
}

const ACTION_BADGE_STYLES: Record<string, string> = {
  STUDENT_VERIFIED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  STUDENT_REFERRED: "bg-blue-50 text-blue-800 border-blue-200",
  INSTITUTE_VALIDATED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  MASTER_COURSE_ADDED: "bg-indigo-50 text-indigo-800 border-indigo-200",
  SCHOLARSHIP_CREATED: "bg-amber-50 text-amber-900 border-amber-200",
  SCHOLARSHIP_UPDATED: "bg-amber-50 text-amber-900 border-amber-200",
  SCHOLARSHIP_DELETED: "bg-red-50 text-red-700 border-red-200",
  A2A_DEPARTMENT_CREATED: "bg-blue-50 text-blue-800 border-blue-200",
  A2A_ROLE_CREATED: "bg-slate-100 text-[#0B1F3A] border-slate-300",
  A2A_ROLE_UPDATED: "bg-slate-100 text-[#0B1F3A] border-slate-300",
  A2A_ROLE_DELETED: "bg-red-50 text-red-700 border-red-200",
  A2A_STAFF_ROLE_UPDATED: "bg-purple-50 text-purple-800 border-purple-200",
  A2A_INVITE_SENT: "bg-amber-50 text-amber-900 border-amber-200",
  A2A_INVITE_ACCEPTED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  A2A_INVITE_REJECTED: "bg-red-50 text-red-700 border-red-200",
  A2A_INVITE_ROLE_UPDATED: "bg-amber-50 text-amber-900 border-amber-200",
  A2A_STAFF_REMOVED: "bg-red-50 text-red-700 border-red-200",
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

export function A2AActivitySection({
  activities,
  departments,
  scopedDepartmentIds,
  isSuperAdmin,
  onRefresh,
}: {
  activities: A2AActivityRecord[];
  departments: A2ADepartmentItem[];
  scopedDepartmentIds: number[];
  isSuperAdmin: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [userFilter, setUserFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [refreshing, setRefreshing] = useState(false);

  const visibleDepartments = useMemo(() => {
    if (isSuperAdmin || scopedDepartmentIds.length === 0) return departments;
    return departments.filter((d) => scopedDepartmentIds.includes(d.id));
  }, [departments, scopedDepartmentIds, isSuperAdmin]);

  const hasHQWide = useMemo(
    () => activities.some((a) => a.departmentId === null),
    [activities],
  );

  const actorOptions = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string | null }
    >();
    for (const act of activities) {
      const key = act.actorEmail.toLowerCase();
      if (!map.has(key)) map.set(key, { email: key, name: act.actorName });
    }
    return Array.from(map.values());
  }, [activities]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activities.filter((act) => {
      if (q) {
        const hay = [
          act.actorName || "",
          act.actorEmail,
          act.actorStaffCode || "",
          act.action,
          formatActionLabel(act.action),
          act.entityLabel,
          act.details || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (userFilter !== "ALL" && act.actorEmail.toLowerCase() !== userFilter) {
        return false;
      }

      if (categoryFilter !== "ALL" && act.entityType !== categoryFilter) {
        return false;
      }

      if (deptFilter !== "ALL") {
        if (deptFilter === "HQ_WIDE") {
          if (act.departmentId !== null) return false;
        } else if (act.departmentId !== Number(deptFilter)) {
          return false;
        }
      }

      return true;
    });
  }, [activities, searchQuery, userFilter, categoryFilter, deptFilter]);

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
          <h3 className="text-base font-bold text-[#0B1F3A]">
            A2A Activity Log
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Audit trail of A2A Portal user actions visible to authorized staff
            and permitted departments.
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
              placeholder="Search user, Staff ID, action..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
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
              {hasHQWide && <option value="HQ_WIDE">HQ / Portal-Wide</option>}
              {visibleDepartments.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.name} ({d.code})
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
              <option value="STUDENT">Student</option>
              <option value="INSTITUTE">Institute</option>
              <option value="MASTER_COURSE">Master Course</option>
              <option value="SCHOLARSHIP">Scholarship</option>
              <option value="STAFF">Staff</option>
              <option value="INVITATION">Invitation</option>
              <option value="ROLE">Role</option>
              <option value="DEPARTMENT">Department</option>
            </select>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
            No A2A activity records match the selected filters.
          </p>
        ) : (
          filtered.map((act) => {
            const dept = act.departmentId
              ? departments.find((d) => d.id === act.departmentId)
              : null;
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
                    {dept && (
                      <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                        {dept.name} ({dept.code})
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
                  {act.actorStaffCode && (
                    <span className="rounded bg-[#0B1F3A] px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      {act.actorStaffCode}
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
