"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  SNACKBAR_EVENT,
  type SnackbarDetail,
  type SnackbarVariant,
} from "@/lib/snackbar";

interface ToastItem {
  id: string;
  message: string;
  variant: SnackbarVariant;
}

const MAX_TOASTS = 5;

export function SnackbarHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;

    const handleSnackbar = (event: Event) => {
      const customEvent = event as CustomEvent<SnackbarDetail>;
      const detail = customEvent.detail;
      if (!detail?.message) return;

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const durationMs =
        typeof detail.durationMs === "number" && detail.durationMs > 0
          ? detail.durationMs
          : 5000;

      setToasts((prev) => {
        const next = [
          ...prev,
          {
            id,
            message: detail.message,
            variant: detail.variant ?? "success",
          },
        ];
        if (next.length > MAX_TOASTS) {
          const overflow = next.slice(0, next.length - MAX_TOASTS);
          for (const removed of overflow) {
            const removedTimer = timers.get(removed.id);
            if (removedTimer) {
              clearTimeout(removedTimer);
              timers.delete(removed.id);
            }
          }
          return next.slice(next.length - MAX_TOASTS);
        }
        return next;
      });

      const timer = setTimeout(() => {
        timers.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      timers.set(id, timer);
    };

    window.addEventListener(SNACKBAR_EVENT, handleSnackbar);
    return () => {
      window.removeEventListener(SNACKBAR_EVENT, handleSnackbar);
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 pointer-events-none"
    >
      {toasts.map((toast) => {
        const styleClasses =
          toast.variant === "error"
            ? "border-red-200 bg-white/95 text-red-900 dark:border-red-800/70 dark:bg-slate-900/95 dark:text-red-100"
            : toast.variant === "info"
              ? "border-blue-200 bg-white/95 text-slate-900 dark:border-blue-800/70 dark:bg-slate-900/95 dark:text-slate-100"
              : "border-emerald-200 bg-white/95 text-slate-900 dark:border-emerald-800/70 dark:bg-slate-900/95 dark:text-slate-100";

        const badgeClasses =
          toast.variant === "error"
            ? "bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300"
            : toast.variant === "info"
              ? "bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300";

        return (
          <div
            key={toast.id}
            className={`ui-pop pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-lg backdrop-blur-md transition-all ${styleClasses}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${badgeClasses}`}
            >
              {toast.variant === "error"
                ? "!"
                : toast.variant === "info"
                  ? "i"
                  : "✓"}
            </span>
            <p className="flex-1 text-xs font-medium leading-relaxed sm:text-sm">
              {toast.message}
            </p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md px-1 text-sm font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
