import type { DataListStatusTone } from "@/components/DataList";

export function getActionTone(action: string): DataListStatusTone {
  if (
    action.includes("REMOVED") ||
    action.includes("DELETED") ||
    action.includes("REJECTED")
  ) {
    return "danger";
  }
  if (action.includes("INVITE") || action.includes("SCHOLARSHIP")) {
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
