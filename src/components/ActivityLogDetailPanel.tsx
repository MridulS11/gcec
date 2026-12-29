"use client";

import type {
  ActivityAuditMetadata,
  DocumentLifecycleEvent,
} from "@/lib/activity-metadata";
import {
  formatActionLabel,
  formatDurationMs,
  formatTimestampDetailed,
} from "@/lib/activity-format";

export interface ExpandableActivityRecord {
  id: number;
  actorEmail: string;
  actorName: string | null;
  actorCode: string | null;
  action: string;
  entityType: string;
  entityLabel: string;
  departmentLabel: string;
  details: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  sessionId?: string | null;
  metadata?: ActivityAuditMetadata | null;
  sensitiveRedacted?: boolean;
  createdAt: string;
}

function triggerBadgeClass(trigger: DocumentLifecycleEvent["trigger"]): string {
  switch (trigger) {
    case "mouse":
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
    case "keyboard":
      return "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300";
    case "browser":
      return "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200";
    default:
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300";
  }
}

function isSuspiciousEvent(type: string): boolean {
  return [
    "RIGHT_CLICK",
    "COPY_EVENT",
    "COPY_SHORTCUT",
    "SAVE_SHORTCUT",
    "PRINT_SHORTCUT",
    "PRINT_DIALOG",
    "SCREENSHOT_SHORTCUT",
    "DEVTOOLS_SHORTCUT",
    "SELECT_ALL_SHORTCUT",
    "DRAG_ATTEMPT",
    "VIEW_SOURCE_SHORTCUT",
    "FOCUS_LOSS_AFTER_CONTEXT_MENU",
  ].includes(type);
}

function MetaField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
}) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </dt>
      <dd
        className={`mt-0.5 break-all text-xs text-slate-900 dark:text-slate-100 ${mono ? "font-mono" : "font-medium"}`}
      >
        {value}
      </dd>
    </div>
  );
}

export function ActivityLogDetailPanel({
  record,
}: {
  record: ExpandableActivityRecord;
}) {
  const meta = record.metadata ?? {};
  const device = meta.device;
  const req = meta.request;
  const actorMeta = meta.actor;
  const lifecycle = meta.lifecycle;
  const counts = lifecycle?.interactionCounts;

  const totalTriggers = counts
    ? counts.rightClick +
      counts.copy +
      counts.saveShortcut +
      counts.printShortcut +
      counts.screenshotKey +
      counts.devToolsShortcut +
      counts.selectAll +
      counts.dragAttempt +
      counts.viewSource +
      counts.focusLossAfterContextMenu +
      counts.other
    : 0;

  const geoSummary = [req?.geoCity, req?.geoRegion, req?.geoCountry]
    .filter(Boolean)
    .join(", ");

  const viewportSummary = lifecycle?.viewport
    ? `${lifecycle.viewport.width} × ${lifecycle.viewport.height}${lifecycle.viewport.devicePixelRatio ? ` @${lifecycle.viewport.devicePixelRatio}x` : ""}`
    : null;

  return (
    <div className="border-t border-slate-200 bg-slate-50/90 px-4 py-4 text-xs dark:border-slate-800 dark:bg-slate-900/60">
      {/* Explanation Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-800">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            <span className="font-bold">
              {record.actorName || record.actorEmail}
            </span>{" "}
            performed{" "}
            <span className="font-bold">
              {formatActionLabel(record.action)}
            </span>{" "}
            on <span className="font-bold">{record.entityLabel}</span>
          </p>
          {record.details && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {record.details}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <span className="rounded-sm border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Log #{record.id}
          </span>
          {record.sensitiveRedacted && (
            <span className="rounded-sm border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300">
              Sensitive fields masked
            </span>
          )}
        </div>
      </div>

      {/* Audit Metadata Grid */}
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetaField
          label="Exact Timestamp"
          value={formatTimestampDetailed(record.createdAt)}
        />
        <MetaField
          label="IP Address"
          value={record.ipAddress || "Not recorded"}
          mono
        />
        <MetaField
          label="Session ID"
          value={record.sessionId || "Not recorded"}
          mono
        />
        <MetaField
          label="Device & Browser"
          value={device?.summary || "Not recorded"}
        />
        <MetaField
          label="Actor Email"
          value={record.actorEmail}
          mono={Boolean(record.sensitiveRedacted)}
        />
        <MetaField
          label="Actor Code / Role"
          value={[
            record.actorCode,
            actorMeta?.portal,
            actorMeta?.role ? formatActionLabel(actorMeta.role) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        <MetaField label="Department Scope" value={record.departmentLabel} />
        <MetaField label="Location (Geo)" value={geoSummary || null} />
        <MetaField
          label="Client Timezone"
          value={lifecycle?.clientTimezone || null}
        />
        <MetaField label="Viewport" value={viewportSummary} />
        <MetaField label="Language" value={req?.acceptLanguage || null} />
        <MetaField label="Referer" value={req?.referer || null} mono />
      </dl>

      {!record.sensitiveRedacted && record.userAgent && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950/50">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Raw User-Agent
          </p>
          <p className="mt-0.5 break-all font-mono text-[11px] text-slate-700 dark:text-slate-300">
            {record.userAgent}
          </p>
        </div>
      )}

      {/* Document Lifecycle Section */}
      {lifecycle && (
        <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Document Lifecycle &amp; Interaction Trace
              </h5>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Single consolidated record from document open to close
              </p>
            </div>
            <span
              className={`rounded-sm px-2 py-0.5 text-[11px] font-semibold ${
                lifecycle.status === "CLOSED"
                  ? "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
              }`}
            >
              {lifecycle.status === "CLOSED" ? "Closed" : "Open"}
            </span>
          </div>

          <dl className="grid gap-3 border-t border-slate-100 pt-2.5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
            <MetaField label="File Name" value={lifecycle.fileName} />
            <MetaField
              label="Owner"
              value={lifecycle.ownerLabel || lifecycle.ownerType || null}
            />
            <MetaField
              label="Duration"
              value={
                lifecycle.status === "OPEN" && lifecycle.durationMs === 0
                  ? "Currently open"
                  : formatDurationMs(lifecycle.durationMs)
              }
            />
            <MetaField
              label="Close Reason"
              value={
                lifecycle.closeReason
                  ? formatActionLabel(lifecycle.closeReason)
                  : lifecycle.status === "OPEN"
                    ? "Still open"
                    : "Closed"
              }
            />
            <MetaField
              label="Opened At"
              value={formatTimestampDetailed(lifecycle.openedAt)}
            />
            <MetaField
              label="Closed At"
              value={
                lifecycle.closedAt
                  ? formatTimestampDetailed(lifecycle.closedAt)
                  : "—"
              }
            />
            <MetaField label="MIME Type" value={lifecycle.mimeType || "—"} />
            <MetaField
              label="Document URL"
              value={lifecycle.documentUrl}
              mono
            />
          </dl>

          {/* Interaction Summary Pills */}
          <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Detected Operations &amp; Triggers
            </p>
            {totalTriggers === 0 ? (
              <span className="inline-flex rounded-sm bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                No copy, save, right-click, or print triggers detected
              </span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {counts!.rightClick > 0 && (
                  <span className="rounded-sm bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    Right-click: {counts!.rightClick}
                  </span>
                )}
                {counts!.saveShortcut > 0 && (
                  <span className="rounded-sm bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                    Save shortcut: {counts!.saveShortcut}
                  </span>
                )}
                {counts!.printShortcut > 0 && (
                  <span className="rounded-sm bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                    Print trigger: {counts!.printShortcut}
                  </span>
                )}
                {counts!.copy > 0 && (
                  <span className="rounded-sm bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    Copy: {counts!.copy}
                  </span>
                )}
                {counts!.screenshotKey > 0 && (
                  <span className="rounded-sm bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                    Screenshot key: {counts!.screenshotKey}
                  </span>
                )}
                {counts!.devToolsShortcut > 0 && (
                  <span className="rounded-sm bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                    DevTools shortcut: {counts!.devToolsShortcut}
                  </span>
                )}
                {counts!.dragAttempt > 0 && (
                  <span className="rounded-sm bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    Drag attempt: {counts!.dragAttempt}
                  </span>
                )}
                {counts!.selectAll > 0 && (
                  <span className="rounded-sm bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                    Select all: {counts!.selectAll}
                  </span>
                )}
                {counts!.viewSource > 0 && (
                  <span className="rounded-sm bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                    View source: {counts!.viewSource}
                  </span>
                )}
                {counts!.focusLossAfterContextMenu > 0 && (
                  <span className="rounded-sm bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                    Post-menu focus loss: {counts!.focusLossAfterContextMenu}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Chronological Timeline */}
          {Array.isArray(lifecycle.events) && lifecycle.events.length > 0 && (
            <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Timeline ({lifecycle.events.length} event
                {lifecycle.events.length === 1 ? "" : "s"})
              </p>
              <ol className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {lifecycle.events.map((ev, idx) => (
                  <li
                    key={`${ev.at}-${ev.type}-${idx}`}
                    className={`flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      isSuspiciousEvent(ev.type)
                        ? "border-amber-200 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/30"
                        : "border-slate-200/70 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50"
                    }`}
                  >
                    <span className="w-14 shrink-0 font-mono text-slate-500 dark:text-slate-400">
                      +{(ev.offsetMs / 1000).toFixed(1)}s
                    </span>
                    <span
                      className={`rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase ${triggerBadgeClass(ev.trigger)}`}
                    >
                      {ev.trigger}
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {formatActionLabel(ev.type)}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {ev.detail}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
