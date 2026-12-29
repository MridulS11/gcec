import type { DataListStatusTone } from "@/components/DataList";

export function getActionTone(action: string): DataListStatusTone {
  if (
    action.includes("REMOVED") ||
    action.includes("DELETED") ||
    action.includes("REJECTED") ||
    action.includes("REVOKED")
  ) {
    return "danger";
  }
  if (
    action.includes("INVITE") ||
    action.includes("SCHOLARSHIP") ||
    action === "DOCUMENT_VIEWED"
  ) {
    return "warning";
  }
  if (
    action.includes("ADDED") ||
    action.includes("ACCEPTED") ||
    action.includes("CREATED") ||
    action.includes("VERIFIED") ||
    action.includes("VALIDATED")
  ) {
    return "success";
  }
  return "info";
}

export function formatActionLabel(action: string): string {
  return action
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}

export function formatTimestamp(iso: string): string {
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

export function formatTimestampDetailed(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "< 1s";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}
