"use client";

import { useEffect, useState } from "react";

export interface PortalDocumentItem {
  title: string;
  fileName: string;
  mimeType?: string;
  url: string;
}

interface LoadedDocState {
  url: string | null;
  blobUrl: string | null;
  mimeType: string | null;
  error: string | null;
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

  useEffect(() => {
    if (!doc || doc.url.startsWith("pending-storage://")) return;

    let cancelled = false;
    let objectUrl: string | null = null;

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

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [doc]);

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
      role="dialog"
      aria-modal="true"
      aria-label={doc.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <h4 className="truncate text-sm font-bold text-[#0B1F3A]">
              {doc.title}
            </h4>
            <p className="truncate text-xs text-slate-500">{doc.fileName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
                The file metadata ({doc.fileName}) was recorded before cloud
                storage was configured, without an active cloud preview asset.
              </p>
            </div>
          ) : isLoading ? (
            <div className="flex h-[50vh] items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-500">
              Loading document...
            </div>
          ) : activeError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-xs text-red-700">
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
