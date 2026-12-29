"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { showSnackbar } from "@/lib/snackbar";

interface ActiveSessionRow {
  id: string;
  organizationType: string | null;
  role: string;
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

export function ActiveSessionsModal({
  open,
  logoutRedirect,
  onClose,
}: {
  open: boolean;
  logoutRedirect: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [sessions, setSessions] = useState<ActiveSessionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/auth/sessions", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          sessions?: ActiveSessionRow[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok) {
          setError(data.error || "Unable to load active sessions.");
          return;
        }
        setError(null);
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      })
      .catch(() => {
        if (active) setError("Network error while loading active sessions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  async function handleRevoke(sid: string, isCurrent: boolean) {
    setBusyId(sid);
    setError(null);
    try {
      const res = await fetch("/api/auth/sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sid }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Failed to revoke session.");
        return;
      }
      if (isCurrent) {
        showSnackbar("Current session signed out.", "info");
        onClose();
        router.push(logoutRedirect);
        router.refresh();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sid));
      showSnackbar("Session revoked.", "success");
    } catch {
      setError("Network error while revoking session.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeAllOthers() {
    setBusyId("ALL_OTHERS");
    setError(null);
    try {
      const res = await fetch("/api/auth/sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allOthers: true }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Failed to sign out other devices.");
        return;
      }
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      showSnackbar("Signed out of all other active sessions.", "success");
    } catch {
      setError("Network error while signing out other devices.");
    } finally {
      setBusyId(null);
    }
  }

  const otherCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <div className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Active Sessions
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Sessions automatically expire after 30 minutes of inactivity.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Close
          </button>
        </div>

        <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Loading active sessions...
            </p>
          ) : sessions.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No server-backed sessions found for this login.
            </p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <span className="truncate">{summarizeDevice(s.userAgent)}</span>
                    {s.isCurrent && (
                      <span className="shrink-0 bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        This device
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    IP: {s.ipAddress || "Unknown"} · Last active{" "}
                    {new Date(s.lastActivityAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleRevoke(s.id, s.isCurrent)}
                  className="shrink-0 border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                >
                  {busyId === s.id ? "..." : s.isCurrent ? "Sign out" : "Revoke"}
                </button>
              </div>
            ))
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          {otherCount > 0 ? (
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleRevokeAllOthers()}
              className="border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {busyId === "ALL_OTHERS"
                ? "Signing out..."
                : `Sign out ${otherCount} other device${otherCount > 1 ? "s" : ""}`}
            </button>
          ) : (
            <span className="text-xs text-slate-400">
              No other active sessions
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
