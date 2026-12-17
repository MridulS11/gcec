"use client";

import { useMemo, useState } from "react";
import type { A2ADepartmentItem } from "./A2AStaffSection";
import {
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListRow,
  DataListShell,
  DataListStatusBadge,
  type DataListStatusTone,
} from "./DataList";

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

function getActionTone(action: string): DataListStatusTone {
  if (action.includes("DELETED") || action.includes("REMOVED") || action.includes("REJECTED")) {
    return "danger";
  }
  if (action.includes("INVITE") || action.includes("SCHOLARSHIP")) {
    return "warning";
  }
  if (action.includes("VERIFIED") || action.includes("VALIDATED") || action.includes("ACCEPTED")) {
    return "success";
  }
  return "info";
}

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
    <DataListShell>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            A2A Activity Log
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Audit trail of A2A Portal user actions visible to authorized staff
            and permitted departments.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefresh}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="mb-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              User
            </label>
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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

      <DataListContainer minWidthClass="min-w-[780px]">
        <DataListHeader columnsClass="grid-cols-[minmax(170px,1.5fr)_minmax(180px,1.6fr)_180px_150px]">
          <DataListHeaderCell label="Target & Details" sortable />
          <DataListHeaderCell label="Actor" sortable />
          <DataListHeaderCell label="Action" sortable />
          <DataListHeaderCell label="Timestamp" sortable alignRight />
        </DataListHeader>

        {filtered.length === 0 ? (
          <DataListEmpty message="No A2A activity records match the selected filters." />
        ) : (
          <DataListBody>
            {filtered.map((act) => {
              const dept = act.departmentId
                ? departments.find((d) => d.id === act.departmentId)
                : null;

              return (
                <DataListRow
                  key={act.id}
                  columnsClass="grid-cols-[minmax(170px,1.5fr)_minmax(180px,1.6fr)_180px_150px]"
                >
                  <DataListCell
                    primary={act.entityLabel}
                    secondary={
                      act.details ||
                      (dept ? `${dept.name} (${dept.code})` : act.entityType)
                    }
                  />
                  <DataListCell
                    primary={act.actorName || act.actorEmail}
                    secondary={`${act.actorEmail}${act.actorStaffCode ? ` · ${act.actorStaffCode}` : ""}`}
                  />
                  <div>
                    <DataListStatusBadge
                      tone={getActionTone(act.action)}
                      label={formatActionLabel(act.action)}
                    />
                  </div>
                  <div className="text-right">
                    <DataListCell
                      primary={formatTimestamp(act.createdAt)}
                      secondary={
                        dept ? `${dept.name} (${dept.code})` : "HQ / Portal"
                      }
                    />
                  </div>
                </DataListRow>
              );
            })}
          </DataListBody>
        )}
      </DataListContainer>
    </DataListShell>
  );
}
