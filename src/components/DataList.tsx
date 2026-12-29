"use client";

import { PaperPlane } from "./PaperPlane";
import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { PaginationMeta } from "@/lib/pagination";

interface DataListResizeContextValue {
  columnWidths: number[] | null;
  resizingIndex: number | null;
  registerHeaderEl: (el: HTMLDivElement | null) => void;
  startResize: (colIndex: number, startClientX: number) => void;
  nudgeResize: (colIndex: number, delta: number) => void;
  resetWidths: () => void;
}

const DataListResizeContext = createContext<DataListResizeContextValue | null>(
  null,
);

// Lower bounds keep every column readable and ensure the trailing Actions menu stays visible.
const MIN_COLUMN_WIDTH = 80;
const MIN_LAST_COLUMN_WIDTH = 96;

function getMinColumnWidth(index: number, totalCols: number): number {
  return index === totalCols - 1 ? MIN_LAST_COLUMN_WIDTH : MIN_COLUMN_WIDTH;
}

/** Converts measured pixel ratios into bounded `minmax(<min>px, <w>fr)` grid tracks. */
function buildGridTemplateColumns(columnWidths: number[]): string {
  return columnWidths
    .map(
      (w, idx) =>
        `minmax(${getMinColumnWidth(idx, columnWidths.length)}px, ${w}fr)`,
    )
    .join(" ");
}

export function DataListShell({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`w-full py-4 sm:py-5 ${className}`}
    >
      {children}
    </section>
  );
}

/** Moves the divider after `colIndex`, keeping the table width constant. */
function resizedWidths(measured: number[], colIndex: number, rawDelta: number) {
  const totalCols = measured.length;
    const next = [...measured];

    if (rawDelta > 0) {
      let maxGrow = 0;
      for (let j = colIndex + 1; j < totalCols; j++) {
        maxGrow += Math.max(
          0,
          measured[j] - getMinColumnWidth(j, totalCols),
        );
      }
      const delta = Math.min(rawDelta, maxGrow);
      next[colIndex] = measured[colIndex] + delta;

      let remaining = delta;
      for (let j = colIndex + 1; j < totalCols && remaining > 0; j++) {
        const minJ = getMinColumnWidth(j, totalCols);
        const canShrink = Math.max(0, measured[j] - minJ);
        const take = Math.min(remaining, canShrink);
        next[j] = measured[j] - take;
        remaining -= take;
      }
    } else if (rawDelta < 0) {
      const minCur = getMinColumnWidth(colIndex, totalCols);
      const maxShrink = Math.max(0, measured[colIndex] - minCur);
      const delta = Math.max(rawDelta, -maxShrink);
      next[colIndex] = measured[colIndex] + delta;
      next[colIndex + 1] = measured[colIndex + 1] - delta;
    }

  return next;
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
  const [columnWidths, setColumnWidths] = useState<number[] | null>(null);
  const [resizingIndex, setResizingIndex] = useState<number | null>(null);
  const headerElRef = useRef<HTMLDivElement | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  const registerHeaderEl = useCallback((el: HTMLDivElement | null) => {
    headerElRef.current = el;
  }, []);

  const resetWidths = useCallback(() => {
    setColumnWidths(null);
  }, []);

  useEffect(() => {
    return () => {
      if (cleanupDragRef.current) {
        cleanupDragRef.current();
        cleanupDragRef.current = null;
      }
    };
  }, []);

  const measureColumns = useCallback(() => {
    const headerEl = headerElRef.current;
    if (!headerEl) return null;

    const totalCols = headerEl.children.length;
    const measured =
      columnWidths && columnWidths.length === totalCols
        ? columnWidths.map((w, i) =>
            Math.max(getMinColumnWidth(i, totalCols), Math.round(w)),
          )
        : Array.from(headerEl.children).map((child, i) =>
            Math.max(
              getMinColumnWidth(i, totalCols),
              Math.round(child.getBoundingClientRect().width),
            ),
          );

    return measured;
  }, [columnWidths]);

  const nudgeResize = useCallback(
    (colIndex: number, delta: number) => {
      const measured = measureColumns();
      if (!measured || colIndex >= measured.length - 1) return;
      setColumnWidths(resizedWidths(measured, colIndex, delta));
    },
    [measureColumns],
  );

  const startResize = useCallback(
    (colIndex: number, startClientX: number) => {
      const measured = measureColumns();
      if (!measured) return;

      if (colIndex < 0 || colIndex >= measured.length - 1) return;

      if (cleanupDragRef.current) {
        cleanupDragRef.current();
      }

      setColumnWidths(measured);
      setResizingIndex(colIndex);

      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      // In-place neighbor-borrowing resize: total table width stays constant so
      // dragging a divider never pushes trailing columns off-screen.
      const handleMouseMove = (ev: MouseEvent) => {
        const rawDelta = Math.round(ev.clientX - startClientX);
        setColumnWidths(resizedWidths(measured, colIndex, rawDelta));
      };

      const cleanup = () => {
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", cleanup);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setResizingIndex(null);
        cleanupDragRef.current = null;
      };

      cleanupDragRef.current = cleanup;
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", cleanup);
    },
    [measureColumns],
  );

  return (
    <DataListResizeContext.Provider
      value={{
        columnWidths,
        resizingIndex,
        registerHeaderEl,
        startResize,
        nudgeResize,
        resetWidths,
      }}
    >
      <div className={`overflow-x-auto touch-pan-x ${className}`}>
        <div role="table" className={minWidthClass}>{children}</div>
      </div>
    </DataListResizeContext.Provider>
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
  const resizeCtx = useContext(DataListResizeContext);
  const items = Children.toArray(children);
  const gridStyle = resizeCtx?.columnWidths
    ? {
        gridTemplateColumns: buildGridTemplateColumns(resizeCtx.columnWidths),
      }
    : undefined;

  return (
    <div
      ref={resizeCtx?.registerHeaderEl}
      role="row"
      style={gridStyle}
      className={`ui-row grid items-center gap-4 border-b-2 border-brand px-3 pb-2.5 pt-1 text-sm font-semibold text-slate-900 ${columnsClass} ${className}`}
    >
      {items.map((child, idx) => {
        const isResizing = resizeCtx?.resizingIndex === idx;
        return (
          <div key={idx} role="columnheader" className="relative flex min-w-0 items-center">
            <div className="min-w-0 flex-1">{child}</div>
            {resizeCtx && idx < items.length - 1 && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize column"
                title="Drag or use arrow keys to resize (double-click or Home to reset)"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                    e.preventDefault();
                    resizeCtx.nudgeResize(idx, e.key === "ArrowLeft" ? -16 : 16);
                  } else if (e.key === "Home") {
                    e.preventDefault();
                    resizeCtx.resetWidths();
                  }
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  resizeCtx.startResize(idx, e.clientX);
                }}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  resizeCtx.resetWidths();
                }}
                className="group/resize absolute -right-2.5 -top-3 -bottom-3 z-10 flex w-3 cursor-col-resize items-center justify-center select-none"
              >
                <span
                  className={`h-5 w-[2px] rounded-full transition-colors ${
                    isResizing
                      ? "bg-blue-600 dark:bg-amber-400"
                      : "bg-slate-200/80 group-hover/resize:bg-blue-500 dark:bg-slate-700/80 dark:group-hover/resize:bg-amber-400"
                  }`}
                />
              </div>
            )}
          </div>
        );
      })}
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
      role="rowgroup"
      className={`divide-y divide-slate-200 ${className}`}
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
  const resizeCtx = useContext(DataListResizeContext);
  const gridStyle = resizeCtx?.columnWidths
    ? {
        gridTemplateColumns: buildGridTemplateColumns(resizeCtx.columnWidths),
      }
    : undefined;

  return (
    <div role="rowgroup">
      <div
        role="row"
        style={gridStyle}
        className={`ui-row grid items-center gap-4 px-3 py-4 transition-colors hover:bg-slate-50 ${columnsClass} ${className}`}
      >
        {Children.map(children, (child) =>
          child ? (
            <div role="cell" className="contents">
              {child}
            </div>
          ) : null,
        )}
      </div>
      {expandedContent ? (
        <div role="row">
        <div role="cell" className="border-t border-slate-100 bg-slate-50/60 px-4 py-5 dark:border-slate-800/70 dark:bg-slate-900/40">
          {expandedContent}
        </div>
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
      className={`inline-flex items-center gap-2 py-1 text-sm text-slate-800 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${dotBg}`}
      >
        {tone === "danger" ? (
          <svg aria-hidden="true" viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5">
            <path
              d="M3.5 3.5l5 5m0-5l-5 5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        ) : tone === "info" ? (
          <svg aria-hidden="true" viewBox="0 0 12 12" fill="currentColor" className="h-2.5 w-2.5">
            <circle cx="6" cy="6" r="2" />
          </svg>
        ) : tone === "neutral" ? (
          <svg aria-hidden="true" viewBox="0 0 12 12" fill="currentColor" className="h-2 w-2">
            <circle cx="6" cy="6" r="2" />
          </svg>
        ) : (
          <svg aria-hidden="true" viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5">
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
    <div role="row">
    <div role="cell">
    <div
      className={`px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400 ${className}`}
    >
      <PaperPlane className="mx-auto mb-3 w-32 text-slate-400" />
      {message}
    </div>
    </div>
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
    <div className={`ui-search relative w-full sm:max-w-xs ${className}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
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
      <input aria-label={placeholder}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-sm border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 hover:border-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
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
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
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

export interface DataListActionItem {
  label: string;
  onClick: () => void;
  tone?: "default" | "primary" | "success" | "warning" | "danger";
  disabled?: boolean;
  hidden?: boolean;
}

const ACTION_TONE_CLASSES: Record<
  NonNullable<DataListActionItem["tone"]>,
  string
> = {
  default:
    "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800",
  primary:
    "text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50",
  success:
    "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50",
  warning:
    "text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/50",
  danger:
    "text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50",
};

export function DataListActionsMenu({
  items,
  label = "Actions",
  emptyLabel = "View only",
}: {
  items: DataListActionItem[];
  label?: string;
  emptyLabel?: string;
}) {
  const visibleItems = items.filter((item) => !item.hidden);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  }>({ top: 0, left: 0, openUp: false });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleCloseOnScroll = () => setOpen(false);

    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleCloseOnScroll, true);
    window.addEventListener("resize", handleCloseOnScroll);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleCloseOnScroll, true);
      window.removeEventListener("resize", handleCloseOnScroll);
    };
  }, [open]);

  if (visibleItems.length === 0) {
    return (
      <div className="flex justify-end">
        <span className="text-xs text-slate-400">{emptyLabel}</span>
      </div>
    );
  }

  function handleToggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const estimatedHeight = visibleItems.length * 36 + 12;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
      const menuWidth = 176;
      const left = Math.max(
        8,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
      );
      setCoords({
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        left,
        openUp,
      });
    }
    setOpen(true);
  }

  return (
    <div className="flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          handleToggle();
        }}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <span>{label}</span>
        <svg aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: 176,
              transform: coords.openUp ? "translateY(-100%)" : undefined,
              zIndex: 60,
            }}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/15 dark:border-slate-700 dark:bg-slate-900"
          >
            {visibleItems.map((item, idx) => (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${ACTION_TONE_CLASSES[item.tone ?? "default"]}`}
              >
                {item.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
