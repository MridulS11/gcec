"use client";

export interface PortalDocumentItem {
  title: string;
  fileName: string;
  mimeType?: string;
  url: string;
}

export function PortalDocumentModal({
  doc,
  onClose,
}: {
  doc: PortalDocumentItem | null;
  onClose: () => void;
}) {
  if (!doc) return null;

  const isPendingStorage = doc.url.startsWith("pending-storage://");
  const isImage =
    Boolean(doc.mimeType?.startsWith("image/")) ||
    /\.(png|jpe?g|webp|gif)(\?|$)/i.test(doc.url);
  const proxySrc = `/api/a2a/document?url=${encodeURIComponent(doc.url)}&name=${encodeURIComponent(doc.fileName)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={doc.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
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
          ) : isImage ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={proxySrc}
              alt={doc.fileName}
              className="mx-auto max-h-[75vh] w-auto rounded-lg border border-slate-200 bg-white object-contain"
            />
          ) : (
            <iframe
              src={proxySrc}
              title={doc.title}
              className="h-[75vh] w-full rounded-lg border border-slate-200 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
