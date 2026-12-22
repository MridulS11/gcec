"use client";

import type { ReactNode } from "react";
import type { PaginationMeta } from "@/lib/pagination";

export function DataListShell({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`w-full rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-5 lg:p-6 shadow-2xs dark:border-slate-800 dark:bg-[#0b1629] ${className}`}
    >
      {children}
    </section>
  );
}

export function DataListContainer({
  children,
  minWidthClass = "min-w-[680px]",
  className = "",
}: {
  children: ReactNode;
  minWidthClass?: string;
  className?: string;
}) {
  return (
    <div className={`overflow-x-auto touch-pan-x ${className}`}>
      <div className={minWidthClass}>{children}</div>
    </div>
  );
}

export function DataListHeader({
  columnsClass,
  children,
  className = "",
}: {
  columnsClass: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`grid items-center gap-4 rounded-xl bg-slate-50/95 px-4 py-3 text-xs font-medium text-slate-500 dark:bg-slate-800/60 dark:text-slate-400 ${columnsClass} ${className}`}
    >
      {children}
    </div>
  );
}

export function DataListHeaderCell({
  label,
  sortable = false,
  alignRight = false,
  className = "",
}: {
  label: string;
  sortable?: boolean;
  alignRight?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center gap-1.5 select-none ${
        alignRight ? "justify-end text-right" : ""
      } ${className}`}
    >
      <span className="truncate">{label}</span>
      {sortable && (
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
        >
          <path
            d="M5.5 11.5V3.5m0 0L3.5 5.5m2-2 2 2M10.5 4.5v8m0 0-2-2m2 2 2-2"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}

export function DataListBody({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`divide-y divide-slate-100 dark:divide-slate-800/70 ${className}`}
    >
      {children}
    </div>
  );
}

export function DataListRow({
  columnsClass,
  children,
  expandedContent,
  className = "",
}: {
  columnsClass: string;
  children: ReactNode;
  expandedContent?: ReactNode;
  className?: string;
}) {
  return (
    <div>
      <div
        className={`grid items-center gap-4 px-4 py-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/35 ${columnsClass} ${className}`}
      >
        {children}
      </div>
      {expandedContent ? (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-5 dark:border-slate-800/70 dark:bg-slate-900/40">
          {expandedContent}
        </div>
      ) : null}
    </div>
  );
}

export function DataListCell({
  primary,
  secondary,
  className = "",
}: {
  primary: ReactNode;
  secondary?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
        {primary}
      </div>
      {secondary !== undefined && secondary !== null && secondary !== false && (
        <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
          {secondary}
        </div>
      )}
    </div>
  );
}

export type DataListStatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral";

export function DataListStatusBadge({
  tone,
  label,
  className = "",
}: {
  tone: DataListStatusTone;
  label: string;
  className?: string;
}) {
  const dotBg =
    tone === "success"
      ? "bg-lime-500 text-white"
      : tone === "warning"
        ? "bg-orange-500 text-white"
        : tone === "danger"
          ? "bg-red-500 text-white"
          : tone === "info"
            ? "bg-blue-500 text-white"
            : "bg-slate-400 text-white";

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-800 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${dotBg}`}
      >
        {tone === "danger" ? (
          <svg viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5">
            <path
              d="M3.5 3.5l5 5m0-5l-5 5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        ) : tone === "info" ? (
          <svg viewBox="0 0 12 12" fill="currentColor" className="h-2.5 w-2.5">
            <circle cx="6" cy="6" r="2" />
          </svg>
        ) : tone === "neutral" ? (
          <svg viewBox="0 0 12 12" fill="currentColor" className="h-2 w-2">
            <circle cx="6" cy="6" r="2" />
          </svg>
        ) : (
          <svg viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5">
            <path
              d="M2.8 6.2 5 8.4l4.2-4.6"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </span>
  );
}

export function DataListEmpty({
  message,
  className = "",
}: {
  message: string;
  className?: string;
}) {
  return (
    <div
      className={`px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400 ${className}`}
    >
      {message}
    </div>
  );
}

export function DataListSearchInput({
  value,
  onChange,
  placeholder = "Search...",
  className = "",
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative w-full sm:max-w-xs ${className}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400"
      >
        <circle
          cx="9"
          cy="9"
          r="5.75"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="m13.5 13.5 3.5 3.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-full border border-blue-300/90 bg-blue-50/45 py-2 pl-9 pr-4 text-xs font-medium text-slate-900 shadow-xs transition-colors placeholder:text-slate-500 hover:border-blue-400 hover:bg-blue-50/70 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:hover:border-blue-400/70 dark:focus:border-blue-400 dark:focus:bg-slate-900 dark:focus:ring-blue-500/25"
      />
    </div>
  );
}

export function DataListPagination({
  pagination,
  onPageChange,
  onPageSizeChange,
  loading = false,
  pageSizeOptions = [10, 25, 50],
  className = "",
}: {
  pagination: PaginationMeta;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  loading?: boolean;
  pageSizeOptions?: number[];
  className?: string;
}) {
  const startItem =
    pagination.total === 0
      ? 0
      : (pagination.page - 1) * pagination.pageSize + 1;
  const endItem = Math.min(
    pagination.total,
    pagination.page * pagination.pageSize,
  );

  return (
    <div
      className={`mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span>
          Showing{" "}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {startItem}–{endItem}
          </span>{" "}
          of{" "}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {pagination.total}
          </span>
        </span>
        {loading && (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            Updating...
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>Rows</span>
            <select
              value={pagination.pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={!pagination.hasPrev || loading}
            onClick={() => onPageChange(pagination.page - 1)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Previous
          </button>
          <span className="px-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={!pagination.hasNext || loading}
            onClick={() => onPageChange(pagination.page + 1)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
