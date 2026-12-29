"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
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
} from "./DataList";
import type { DeptScopeItem } from "./PermissionMatrixEditor";
import type { ActivityAuditMetadata } from "@/lib/activity-metadata";
import { ActivityLogDetailPanel } from "./ActivityLogDetailPanel";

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
  ipAddress?: string | null;
  userAgent?: string | null;
  sessionId?: string | null;
  metadata?: ActivityAuditMetadata | null;
  sensitiveRedacted?: boolean;
  createdAt: string;
}

import {
  formatActionLabel,
  formatTimestamp,
  getActionTone,
} from "@/lib/activity-format";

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
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const [userFilter, setUserFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [pagedActivities, setPagedActivities] =
    useState<ActivityRecord[]>(activities);
  const [pagination, setPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 15, activities.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());

  function toggleExpanded(id: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const hasInstituteWide = useMemo(
    () =>
      [...activities, ...pagedActivities].some((a) => a.departmentId === null),
    [activities, pagedActivities],
  );

  const visibleDeptOptions = useMemo(() => {
    if (departments.length > 0) return departments;
    const seen = new Set<number>();
    const list: DeptScopeItem[] = [];
    for (const act of [...activities, ...pagedActivities]) {
      if (act.departmentId && !seen.has(act.departmentId)) {
        const match = allDepartments.find((d) => d.id === act.departmentId);
        if (match) {
          seen.add(match.id);
          list.push(match);
        }
      }
    }
    return list;
  }, [departments, activities, pagedActivities, allDepartments]);

  const actorOptions = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string | null; memberCode: string | null }
    >();
    for (const act of [...activities, ...pagedActivities]) {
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
  }, [activities, pagedActivities]);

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

      const res = await fetch(
        `/api/institute/activities?${params.toString()}`,
        { cache: "no-store" },
      );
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

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    userFilter !== "ALL" ||
    deptFilter !== "ALL" ||
    categoryFilter !== "ALL";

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
            Activity Log
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Audit trail of user actions across your institute, filtered to your
            permitted departments.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefresh}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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

      {/* Department-Wise Tabs (+ Institute-Wide for Super Admin / VC / Registrar) */}
      {(visibleDeptOptions.length > 0 || hasInstituteWide) && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDeptFilter("ALL");
              setPage(1);
            }}
            className={`rounded-sm px-3 py-1 text-xs font-semibold transition-colors ${
              deptFilter === "ALL"
                ? "bg-brand text-white dark:bg-blue-600"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {hasInstituteWide ? "All Activities" : "All Permitted Depts"}
          </button>
          {hasInstituteWide && (
            <button
              type="button"
              onClick={() => {
                setDeptFilter("GENERAL");
                setPage(1);
              }}
              className={`rounded-sm px-3 py-1 text-xs font-semibold transition-colors ${
                deptFilter === "GENERAL"
                  ? "bg-brand text-white dark:bg-blue-600"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              Institute-Wide
            </button>
          )}
          {visibleDeptOptions.map((d) => (
            <button
              key={`pill-${d.id}`}
              type="button"
              onClick={() => {
                setDeptFilter(String(d.id));
                setPage(1);
              }}
              className={`rounded-sm px-3 py-1 text-xs font-semibold transition-colors ${
                deptFilter === String(d.id)
                  ? "bg-brand text-white dark:bg-blue-600"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {d.parentDepartmentId ? `↳ ${d.name}` : d.name} ({d.code})
            </button>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="mb-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="field-instituteactivitysection-257" className="mb-1 block text-xs font-bold text-slate-500">
              Search Activity
            </label>
            <input id="field-instituteactivitysection-257"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search user, Member ID, action, item..."
              className="w-full rounded-lg border border-blue-300/90 bg-blue-50/40 px-3 py-2 text-xs font-medium text-slate-900 shadow-2xs transition-colors placeholder:text-slate-500 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label htmlFor="field-instituteactivitysection-273" className="mb-1 block text-xs font-bold text-slate-500">
              User
            </label>
            <select id="field-instituteactivitysection-273"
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
            <label htmlFor="field-instituteactivitysection-294" className="mb-1 block text-xs font-bold text-slate-500">
              Department
            </label>
            <select id="field-instituteactivitysection-294"
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">
                {hasInstituteWide
                  ? "All Activities"
                  : "All Permitted Departments"}
              </option>
              {hasInstituteWide && (
                <option value="GENERAL">Institute-Wide</option>
              )}
              {visibleDeptOptions.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.parentDepartmentId ? `↳ ${d.name}` : d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="field-instituteactivitysection-322" className="mb-1 block text-xs font-bold text-slate-500">
              Category
            </label>
            <select id="field-instituteactivitysection-322"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">All Categories</option>
              <option value="DEPARTMENT">Department</option>
              <option value="COURSE">Course</option>
              <option value="SUBJECT">Subject</option>
              <option value="MEMBER">Member</option>
              <option value="INVITATION">Invitation</option>
              <option value="ROLE">Role</option>
              <option value="DOCUMENT">Document Access</option>
            </select>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Showing {pagedActivities.length} of {pagination.total} record
            {pagination.total === 1 ? "" : "s"}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setUserFilter("ALL");
                setDeptFilter("ALL");
                setCategoryFilter("ALL");
                setPage(1);
              }}
              className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Activity Feed */}
      <DataListContainer minWidthClass="min-w-[820px]">
        <DataListHeader columnsClass="grid-cols-[minmax(170px,1.5fr)_minmax(180px,1.6fr)_180px_150px_44px]">
          <DataListHeaderCell label="Target & Details" sortable />
          <DataListHeaderCell label="Actor" sortable />
          <DataListHeaderCell label="Action" sortable />
          <DataListHeaderCell label="Timestamp" sortable alignRight />
          <DataListHeaderCell label="" />
        </DataListHeader>

        {pagedActivities.length === 0 ? (
          <DataListEmpty
            message={
              !hasActiveFilters
                ? "No activity recorded yet in your permitted departments."
                : "No activity records match the selected filters."
            }
          />
        ) : (
          <DataListBody>
            {pagedActivities.map((act) => {
              const deptLabel = resolveDepartmentLabel(act.departmentId);
              const displayDept = deptLabel || "Institute-Wide";
              const isExpanded = expandedIds.has(act.id);

              return (
                <DataListRow
                  key={act.id}
                  columnsClass="grid-cols-[minmax(170px,1.5fr)_minmax(180px,1.6fr)_180px_150px_44px]"
                  expandedContent={
                    isExpanded ? (
                      <ActivityLogDetailPanel
                        record={{
                          id: act.id,
                          actorEmail: act.actorEmail,
                          actorName: act.actorName,
                          actorCode: act.actorMemberCode,
                          action: act.action,
                          entityType: act.entityType,
                          entityLabel: act.entityLabel,
                          departmentLabel: displayDept,
                          details: act.details,
                          ipAddress: act.ipAddress,
                          userAgent: act.userAgent,
                          sessionId: act.sessionId,
                          metadata: act.metadata,
                          sensitiveRedacted: act.sensitiveRedacted,
                          createdAt: act.createdAt,
                        }}
                      />
                    ) : undefined
                  }
                >
                  <DataListCell
                    primary={act.entityLabel}
                    secondary={
                      act.details ||
                      deptLabel ||
                      (act.departmentId === null
                        ? "Institute-Wide"
                        : act.entityType)
                    }
                  />
                  <DataListCell
                    primary={act.actorName || act.actorEmail}
                    secondary={`${act.actorEmail}${act.actorMemberCode ? ` · ${act.actorMemberCode}` : ""}`}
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
                      secondary={displayDept}
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={
                        isExpanded
                          ? `Collapse log #${act.id}`
                          : `Expand log #${act.id}`
                      }
                      onClick={() => toggleExpanded(act.id)}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>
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
