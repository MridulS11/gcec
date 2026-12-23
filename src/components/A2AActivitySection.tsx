"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { A2ADepartmentItem } from "./A2AStaffSection";
import {
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListPagination,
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
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const [userFilter, setUserFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [pagedActivities, setPagedActivities] =
    useState<A2AActivityRecord[]>(activities);
  const [pagination, setPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 15, activities.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const hasHqWide = useMemo(
    () =>
      isSuperAdmin ||
      [...activities, ...pagedActivities].some((a) => a.departmentId === null),
    [isSuperAdmin, activities, pagedActivities],
  );

  const visibleDepartments = useMemo(() => {
    if (isSuperAdmin || scopedDepartmentIds.length === 0) return departments;
    return departments.filter((d) => scopedDepartmentIds.includes(d.id));
  }, [departments, scopedDepartmentIds, isSuperAdmin]);

  const actorOptions = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string | null }
    >();
    for (const act of [...activities, ...pagedActivities]) {
      const key = act.actorEmail.toLowerCase();
      if (!map.has(key)) map.set(key, { email: key, name: act.actorName });
    }
    return Array.from(map.values());
  }, [activities, pagedActivities]);

  const fetchActivities = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
      if (userFilter !== "ALL") params.set("actorEmail", userFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (categoryFilter !== "ALL") params.set("entityType", categoryFilter);

      const res = await fetch(`/api/a2a/activities?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedActivities(data.activities || []);
        if (data.pagination) setPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [page, pageSize, debouncedSearch, userFilter, deptFilter, categoryFilter]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchActivities();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchActivities]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([fetchActivities(), onRefresh()]);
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
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
          <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
        </button>
      </div>

      {/* Department-Wise Tabs (+ HQ / Portal for Super Admin) */}
      {(visibleDepartments.length > 0 || hasHqWide) && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDeptFilter("ALL");
              setPage(1);
            }}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
              deptFilter === "ALL"
                ? "bg-[#0B1F3A] text-white dark:bg-blue-600"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {hasHqWide ? "All Activities" : "All Permitted Depts"}
          </button>
          {hasHqWide && (
            <button
              type="button"
              onClick={() => {
                setDeptFilter("GENERAL");
                setPage(1);
              }}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                deptFilter === "GENERAL"
                  ? "bg-[#0B1F3A] text-white dark:bg-blue-600"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              HQ / Portal
            </button>
          )}
          {visibleDepartments.map((d) => (
            <button
              key={`pill-${d.id}`}
              type="button"
              onClick={() => {
                setDeptFilter(String(d.id));
                setPage(1);
              }}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                deptFilter === String(d.id)
                  ? "bg-[#0B1F3A] text-white dark:bg-blue-600"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {d.name} ({d.code})
            </button>
          ))}
        </div>
      )}

      <div className="mb-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Search Activity
            </label>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search user, Staff ID, action..."
              className="w-full rounded-lg border border-blue-300/90 bg-blue-50/40 px-3 py-2 text-xs font-medium text-slate-900 shadow-2xs transition-colors placeholder:text-slate-500 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              User
            </label>
            <select
              value={userFilter}
              onChange={(e) => {
                setUserFilter(e.target.value);
                setPage(1);
              }}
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
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">
                {hasHqWide ? "All Activities" : "All Permitted Departments"}
              </option>
              {hasHqWide && <option value="GENERAL">HQ / Portal</option>}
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
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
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

        {pagedActivities.length === 0 ? (
          <DataListEmpty message="No A2A activity records match the selected filters." />
        ) : (
          <DataListBody>
            {pagedActivities.map((act) => {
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

      <DataListPagination
        pagination={pagination}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        pageSizeOptions={[15, 30, 50]}
        loading={fetchingPage}
      />
    </DataListShell>
  );
}
