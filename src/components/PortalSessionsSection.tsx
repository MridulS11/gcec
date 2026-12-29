"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { ConfirmDeleteModal } from "./ActionModal";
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
  DataListShell,
  DataListStatusBadge,
} from "./DataList";

export interface PortalSessionRecord {
  id: string;
  userName: string;
  userEmail: string;
  userCode: string | null;
  roleLabel: string;
  ipAddress: string | null;
  userAgent: string | null;
  lastActivityAt: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

function summarizeDevice(ua: string | null): string {
  if (!ua) return "Unknown browser / device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Mac OS X/.test(ua)
    ? "macOS"
    : /Windows/.test(ua)
      ? "Windows"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "Device";
  return `${browser} on ${os}`;
}

export function PortalSessionsSection({
  portal,
  endpoint,
  canManage,
}: {
  portal: "A2A" | "INSTITUTE";
  endpoint: string;
  canManage: boolean;
}) {
  const [sessions, setSessions] = useState<PortalSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(0, 1, 15),
  );
  const [revokeTarget, setRevokeTarget] = useState<
    | { mode: "ONE"; session: PortalSessionRecord }
    | { mode: "ALL_USER"; email: string; name: string }
    | null
  >(null);
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(
    async (opts?: { isRefresh?: boolean }) => {
      if (opts?.isRefresh) setRefreshing(true);
      try {
        const sp = new URLSearchParams({
          page: String(page),
          pageSize: "15",
        });
        if (debouncedSearch.trim()) {
          sp.set("q", debouncedSearch.trim());
        }
        const res = await fetch(`${endpoint}?${sp.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json().catch(() => ({}))) as {
          sessions?: PortalSessionRecord[];
          pagination?: PaginationMeta;
          error?: string;
        };
        if (!res.ok) {
          showSnackbar(data.error || "Unable to load active sessions.", "error");
          return;
        }
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        if (data.pagination) setPagination(data.pagination);
      } catch {
        showSnackbar("Network error while loading active sessions.", "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [endpoint, page, debouncedSearch],
  );

  useEffect(() => {
    let active = true;
    const sp = new URLSearchParams({
      page: String(page),
      pageSize: "15",
    });
    if (debouncedSearch.trim()) {
      sp.set("q", debouncedSearch.trim());
    }
    fetch(`${endpoint}?${sp.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          sessions?: PortalSessionRecord[];
          pagination?: PaginationMeta;
          error?: string;
        };
        if (!active) return;
        if (!res.ok) {
          showSnackbar(data.error || "Unable to load active sessions.", "error");
          return;
        }
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        if (data.pagination) setPagination(data.pagination);
      })
      .catch(() => {
        if (active) {
          showSnackbar("Network error while loading active sessions.", "error");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [endpoint, page, debouncedSearch]);

  async function confirmRevoke() {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      const res = await fetch(endpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          revokeTarget.mode === "ONE"
            ? { sid: revokeTarget.session.id }
            : { targetEmail: revokeTarget.email },
        ),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showSnackbar(data.error || "Failed to revoke session(s).", "error");
        return;
      }
      showSnackbar(
        revokeTarget.mode === "ONE"
          ? "Session revoked."
          : `All active sessions revoked for ${revokeTarget.name}.`,
        "success",
      );
      setRevokeTarget(null);
      await load({ isRefresh: true });
    } catch {
      showSnackbar("Network error while revoking session(s).", "error");
    } finally {
      setRevoking(false);
    }
  }

  const columnsClass = canManage
    ? "grid-cols-[minmax(160px,1.4fr)_minmax(140px,1.1fr)_minmax(160px,1.3fr)_minmax(150px,1.1fr)_100px_96px]"
    : "grid-cols-[minmax(160px,1.4fr)_minmax(140px,1.1fr)_minmax(160px,1.3fr)_minmax(150px,1.1fr)_100px]";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-brand">
            Active Sessions
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            {portal === "A2A"
              ? "Monitor and revoke active A2A staff sessions within your permitted scope."
              : "Monitor and revoke active institute member sessions within your permitted scope."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load({ isRefresh: true })}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <DataListShell>
        <div className="flex flex-wrap items-center gap-2">
          <DataListSearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search by name, email, code, or designation..."
          />
        </div>
        <DataListContainer>
          <DataListHeader columnsClass={columnsClass}>
            <DataListHeaderCell label="User" />
            <DataListHeaderCell label="Role / Code" />
            <DataListHeaderCell label="Device / IP" />
            <DataListHeaderCell label="Last Active" />
            <DataListHeaderCell label="Status" />
            {canManage && <DataListHeaderCell label="Actions" alignRight />}
          </DataListHeader>
          {loading ? (
            <DataListEmpty message="Loading active sessions..." />
          ) : sessions.length === 0 ? (
            <DataListEmpty message="No active sessions found." />
          ) : (
            <DataListBody>
              {sessions.map((s) => (
                <DataListRow key={s.id} columnsClass={columnsClass}>
                  <DataListCell primary={s.userName} secondary={s.userEmail} />
                  <DataListCell
                    primary={s.roleLabel}
                    secondary={s.userCode || "—"}
                  />
                  <DataListCell
                    primary={summarizeDevice(s.userAgent)}
                    secondary={`IP: ${s.ipAddress || "Unknown"}`}
                  />
                  <DataListCell
                    primary={new Date(s.lastActivityAt).toLocaleString()}
                    secondary={`Signed in ${new Date(s.createdAt).toLocaleString()}`}
                  />
                  <div>
                    <DataListStatusBadge
                      tone={s.isCurrent ? "success" : "info"}
                      label={s.isCurrent ? "Current" : "Active"}
                    />
                  </div>
                  {canManage && (
                    <div className="flex justify-end">
                      <DataListActionsMenu
                        items={[
                          {
                            label: s.isCurrent
                              ? "Revoke current session"
                              : "Revoke session",
                            tone: "danger",
                            onClick: () =>
                              setRevokeTarget({ mode: "ONE", session: s }),
                          },
                          {
                            label: "Revoke all for user",
                            tone: "danger",
                            onClick: () =>
                              setRevokeTarget({
                                mode: "ALL_USER",
                                email: s.userEmail,
                                name: s.userName,
                              }),
                          },
                        ]}
                      />
                    </div>
                  )}
                </DataListRow>
              ))}
            </DataListBody>
          )}
        </DataListContainer>
        <DataListPagination
          pagination={pagination}
          onPageChange={(next) => setPage(next)}
        />
      </DataListShell>

      <ConfirmDeleteModal
        open={revokeTarget !== null}
        title={
          revokeTarget?.mode === "ALL_USER"
            ? "Revoke All Sessions"
            : "Revoke Active Session"
        }
        itemName={
          revokeTarget?.mode === "ALL_USER"
            ? `${revokeTarget.name} (${revokeTarget.email})`
            : revokeTarget?.mode === "ONE"
              ? `${revokeTarget.session.userName} — ${summarizeDevice(revokeTarget.session.userAgent)}`
              : ""
        }
        warningMessage={
          revokeTarget?.mode === "ALL_USER"
            ? "All active sessions for this user will be signed out immediately."
            : revokeTarget?.mode === "ONE"
              ? `Session from IP ${revokeTarget.session.ipAddress || "Unknown"} will be signed out immediately.`
              : undefined
        }
        confirmLabel={revoking ? "Revoking..." : "Revoke"}
        busy={revoking}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => void confirmRevoke()}
      />
    </div>
  );
}
