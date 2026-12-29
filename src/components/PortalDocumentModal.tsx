"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentLifecycleEvent } from "@/lib/activity-metadata";

export interface PortalDocumentItem {
  title: string;
  fileName: string;
  mimeType?: string;
  url: string;
  ownerType?: "STUDENT" | "INSTITUTE" | "OTHER";
  ownerLabel?: string;
}

interface LoadedDocState {
  url: string | null;
  blobUrl: string | null;
  mimeType: string | null;
  error: string | null;
}

interface LifecycleSessionRef {
  logId: number | null;
  lifecycleToken: string | null;
  openedAtMs: number;
  lastContextMenuMs: number;
  eventQueue: DocumentLifecycleEvent[];
  closedSent: boolean;
  openResolved: boolean;
  pendingCloseReason: string | null;
}

export function PortalDocumentModal({
  doc,
  onClose,
}: {
  doc: PortalDocumentItem | null;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<LoadedDocState>({
    url: null,
    blobUrl: null,
    mimeType: null,
    error: null,
  });

  const viewerRef = useRef<HTMLDivElement | null>(null);
  const lifecycleRef = useRef<LifecycleSessionRef>({
    logId: null,
    lifecycleToken: null,
    openedAtMs: 0,
    lastContextMenuMs: 0,
    eventQueue: [],
    closedSent: false,
    openResolved: false,
    pendingCloseReason: null,
  });

  const sendLifecycleUpdate = useCallback(
    (opts: { closed?: boolean; closeReason?: string; useBeacon?: boolean }) => {
      const state = lifecycleRef.current;
      if (!state.logId || !state.lifecycleToken) return;
      if (opts.closed && state.closedSent) return;

      const events = state.eventQueue.splice(0, 60);
      if (!opts.closed && events.length === 0) return;

      const nowMs = Date.now();
      const durationMs = Math.max(0, nowMs - state.openedAtMs);
      const payload = {
        action: "UPDATE",
        logId: state.logId,
        lifecycleToken: state.lifecycleToken,
        events,
        ...(opts.closed
          ? {
              closed: true,
              closeReason: opts.closeReason || "CLOSED",
              closedAt: new Date(nowMs).toISOString(),
              durationMs,
            }
          : { durationMs }),
      };

      if (opts.closed) {
        state.closedSent = true;
      }

      if (
        opts.useBeacon &&
        typeof navigator !== "undefined" &&
        typeof navigator.sendBeacon === "function"
      ) {
        try {
          const blob = new Blob([JSON.stringify(payload)], {
            type: "application/json",
          });
          navigator.sendBeacon("/api/audit/document-lifecycle", blob);
          return;
        } catch {
          // fall through to fetch
        }
      }

      void fetch("/api/audit/document-lifecycle", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: Boolean(opts.closed),
      }).catch(() => {});
    },
    [],
  );

  const pushEvent = useCallback(
    (
      type: string,
      trigger: DocumentLifecycleEvent["trigger"],
      detail: string,
      target?: string,
    ) => {
      const state = lifecycleRef.current;
      if (state.closedSent) return;
      const nowMs = Date.now();
      state.eventQueue.push({
        at: new Date(nowMs).toISOString(),
        offsetMs: Math.max(0, nowMs - state.openedAtMs),
        type,
        trigger,
        detail,
        target,
      });
      if (state.eventQueue.length > 100) {
        state.eventQueue.shift();
      }
    },
    [],
  );

  const handleRequestClose = useCallback(
    (reason: string) => {
      const state = lifecycleRef.current;
      if (state.openResolved && state.logId && !state.closedSent) {
        sendLifecycleUpdate({ closed: true, closeReason: reason });
      } else if (!state.openResolved) {
        state.pendingCloseReason = reason;
      }
      onClose();
    },
    [onClose, sendLifecycleUpdate],
  );

  useEffect(() => {
    if (!doc || doc.url.startsWith("pending-storage://")) return;

    let cancelled = false;
    let objectUrl: string | null = null;

    const openedAtMs = Date.now();
    lifecycleRef.current = {
      logId: null,
      lifecycleToken: null,
      openedAtMs,
      lastContextMenuMs: 0,
      eventQueue: [],
      closedSent: false,
      openResolved: false,
      pendingCloseReason: null,
    };

    const viewport =
      typeof window !== "undefined"
        ? {
            width: window.innerWidth,
            height: window.innerHeight,
            devicePixelRatio: window.devicePixelRatio || 1,
          }
        : null;
    const clientTimezone =
      typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
        : null;

    // 1. Open single lifecycle audit log
    (async () => {
      try {
        const res = await fetch("/api/audit/document-lifecycle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "OPEN",
            documentTitle: doc.title,
            fileName: doc.fileName,
            mimeType: doc.mimeType ?? null,
            documentUrl: doc.url,
            ownerType: doc.ownerType ?? "OTHER",
            ownerLabel: doc.ownerLabel ?? null,
            clientTimezone,
            viewport,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          logId?: number | null;
          lifecycleToken?: string | null;
        } | null;
        const state = lifecycleRef.current;
        if (state.openedAtMs !== openedAtMs) return;
        state.openResolved = true;
        if (res.ok && data?.logId && data?.lifecycleToken) {
          state.logId = data.logId;
          state.lifecycleToken = data.lifecycleToken;
          if (state.pendingCloseReason || cancelled) {
            sendLifecycleUpdate({
              closed: true,
              closeReason: state.pendingCloseReason || "CLOSED",
            });
          } else if (state.eventQueue.length > 0) {
            sendLifecycleUpdate({ closed: false });
          }
        }
      } catch {
        lifecycleRef.current.openResolved = true;
      }
    })();

    // 2. Load document blob through authenticated proxy
    (async () => {
      try {
        const res = await fetch(
          `/api/a2a/document?url=${encodeURIComponent(doc.url)}&name=${encodeURIComponent(doc.fileName)}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          if (!cancelled) {
            setLoaded({
              url: doc.url,
              blobUrl: null,
              mimeType: null,
              error:
                errData?.error ||
                `Failed to load document (HTTP ${res.status}).`,
            });
          }
          return;
        }
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          setLoaded({
            url: doc.url,
            blobUrl: objectUrl,
            mimeType: blob.type || doc.mimeType || null,
            error: null,
          });
        } else {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
      } catch {
        if (!cancelled) {
          setLoaded({
            url: doc.url,
            blobUrl: null,
            mimeType: null,
            error: "Network error while loading document.",
          });
        }
      }
    })();

    // 3. Interaction trigger listeners (mouse right-click, shortcuts, copy, drag, print, tab visibility)
    const onContextMenu = (e: MouseEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const targetDesc = targetEl?.tagName?.toLowerCase() || "viewer";
      lifecycleRef.current.lastContextMenuMs = Date.now();
      pushEvent(
        "RIGHT_CLICK",
        "mouse",
        `Opened context menu on ${targetDesc} element`,
        targetDesc,
      );
    };

    const onWindowBlur = () => {
      const lastCtx = lifecycleRef.current.lastContextMenuMs;
      if (lastCtx > 0 && Date.now() - lastCtx <= 4000) {
        lifecycleRef.current.lastContextMenuMs = 0;
        pushEvent(
          "FOCUS_LOSS_AFTER_CONTEXT_MENU",
          "mouse",
          "Window lost focus shortly after right-click menu (possible Save / OS menu action)",
        );
      }
    };

    const onDragStart = (e: DragEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const targetDesc = targetEl?.tagName?.toLowerCase() || "document";
      pushEvent(
        "DRAG_ATTEMPT",
        "mouse",
        `Attempted to drag ${targetDesc} out of viewer`,
        targetDesc,
      );
    };

    const onCopy = () => {
      pushEvent(
        "COPY_EVENT",
        "browser",
        "Clipboard copy event triggered (menu or keyboard shortcut)",
      );
    };

    const onBeforePrint = () => {
      pushEvent("PRINT_DIALOG", "browser", "Browser print dialog opened");
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        pushEvent("TAB_HIDDEN", "browser", "Viewer tab/window lost visibility");
      } else {
        pushEvent("TAB_VISIBLE", "browser", "Viewer tab/window returned to view");
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (e.key === "Escape") {
        handleRequestClose("ESCAPE_KEY");
        return;
      }

      if (mod && key === "s") {
        pushEvent(
          "SAVE_SHORTCUT",
          "keyboard",
          `Pressed ${e.metaKey ? "Cmd" : "Ctrl"}+S (Save attempt)`,
        );
        return;
      }
      if (mod && key === "p") {
        pushEvent(
          "PRINT_SHORTCUT",
          "keyboard",
          `Pressed ${e.metaKey ? "Cmd" : "Ctrl"}+P (Print attempt)`,
        );
        return;
      }
      if (mod && key === "c") {
        pushEvent(
          "COPY_SHORTCUT",
          "keyboard",
          `Pressed ${e.metaKey ? "Cmd" : "Ctrl"}+C (Copy attempt)`,
        );
        return;
      }
      if (mod && key === "a") {
        pushEvent(
          "SELECT_ALL_SHORTCUT",
          "keyboard",
          `Pressed ${e.metaKey ? "Cmd" : "Ctrl"}+A (Select all)`,
        );
        return;
      }
      if (mod && key === "u") {
        pushEvent(
          "VIEW_SOURCE_SHORTCUT",
          "keyboard",
          `Pressed ${e.metaKey ? "Cmd" : "Ctrl"}+U (View source attempt)`,
        );
        return;
      }
      if (
        e.key === "F12" ||
        (mod && e.shiftKey && ["i", "j", "c"].includes(key))
      ) {
        pushEvent(
          "DEVTOOLS_SHORTCUT",
          "keyboard",
          e.key === "F12"
            ? "Pressed F12 (DevTools attempt)"
            : `Pressed ${e.metaKey ? "Cmd" : "Ctrl"}+Shift+${key.toUpperCase()} (DevTools attempt)`,
        );
        return;
      }
      if (
        e.key === "PrintScreen" ||
        (e.metaKey && e.shiftKey && ["3", "4", "5", "s"].includes(key)) ||
        (e.ctrlKey && e.shiftKey && key === "s")
      ) {
        pushEvent(
          "SCREENSHOT_SHORTCUT",
          "keyboard",
          e.key === "PrintScreen"
            ? "Pressed PrintScreen (Screenshot key)"
            : `Pressed screenshot shortcut (${e.metaKey ? "Cmd" : "Ctrl"}+Shift+${key.toUpperCase()})`,
        );
      }
    };

    const onPageHide = () => {
      sendLifecycleUpdate({
        closed: true,
        closeReason: "PAGE_UNLOAD",
        useBeacon: true,
      });
    };

    const container = viewerRef.current;
    container?.addEventListener("contextmenu", onContextMenu);
    container?.addEventListener("dragstart", onDragStart);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("copy", onCopy);
    document.addEventListener("visibilitychange", onVisibilityChange);

    const flushInterval = window.setInterval(() => {
      if (lifecycleRef.current.openResolved) {
        sendLifecycleUpdate({ closed: false });
      }
    }, 15_000);

    return () => {
      cancelled = true;
      window.clearInterval(flushInterval);
      container?.removeEventListener("contextmenu", onContextMenu);
      container?.removeEventListener("dragstart", onDragStart);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("visibilitychange", onVisibilityChange);

      if (lifecycleRef.current.openResolved && !lifecycleRef.current.closedSent) {
        sendLifecycleUpdate({
          closed: true,
          closeReason: lifecycleRef.current.pendingCloseReason || "CLOSED",
        });
      } else {
        lifecycleRef.current.pendingCloseReason = "CLOSED";
      }

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [doc, handleRequestClose, pushEvent, sendLifecycleUpdate]);

  if (!doc) return null;

  const isPendingStorage = doc.url.startsWith("pending-storage://");
  const isLoading = !isPendingStorage && loaded.url !== doc.url;
  const activeError =
    !isPendingStorage && loaded.url === doc.url ? loaded.error : null;
  const activeBlobUrl =
    !isPendingStorage && loaded.url === doc.url ? loaded.blobUrl : null;
  const resolvedMime =
    loaded.url === doc.url
      ? loaded.mimeType || doc.mimeType
      : doc.mimeType;
  const isImage =
    Boolean(resolvedMime?.startsWith("image/")) ||
    /\.(png|jpe?g|webp|gif)(\?|$)/i.test(doc.url);

  return (
    <div
      ref={viewerRef}
      role="dialog"
      aria-modal="true"
      aria-label={doc.title}
      className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <h4 className="truncate text-sm font-bold text-brand">
              {doc.title}
            </h4>
            {doc.ownerLabel && (
              <p className="truncate text-xs text-slate-500">
                {doc.ownerLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => handleRequestClose("CLOSE_BUTTON")}
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        <div className="bg-slate-100 p-4">
          {isPendingStorage ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
              <p className="font-semibold">
                Document preview unavailable in cloud storage.
              </p>
              <p className="mt-1 text-amber-800">
                The file metadata was recorded before cloud storage was
                configured, without an active cloud preview asset.
              </p>
            </div>
          ) : isLoading ? (
            <div className="flex h-[50vh] items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-500">
              Loading document...
            </div>
          ) : activeError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-xs text-red-700"
            >
              <p className="font-semibold">Unable to display document</p>
              <p className="mt-1">{activeError}</p>
            </div>
          ) : activeBlobUrl && isImage ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={activeBlobUrl}
              alt={doc.fileName}
              className="mx-auto max-h-[65dvh] w-auto rounded-lg border border-slate-200 bg-white object-contain sm:max-h-[75vh]"
            />
          ) : activeBlobUrl ? (
            <iframe
              src={activeBlobUrl}
              title={doc.title}
              className="h-[65dvh] w-full rounded-lg border border-slate-200 bg-white sm:h-[75vh]"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
