"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type ImageFramePreset = "AVATAR_1_1" | "BANNER_16_10";
export type ImageUploadSlot =
  | "student_photo"
  | "institute_banner"
  | "staff_photo"
  | "institute_section_image";

export interface EditedImagePayload {
  originalFile: File;
  processedBlob: Blob;
}

export interface UploadedImageSetResponse {
  ok: true;
  folder: string;
  uploaderId: string;
  url: string;
  images: {
    originalUrl: string;
    processedUrl: string;
    webpUrl: string;
    thumbnailUrl: string;
  };
}

interface PresetConfig {
  label: string;
  aspectLabel: string;
  frameWidth: number;
  frameHeight: number;
  exportWidth: number;
  exportHeight: number;
  circular: boolean;
}

const PRESETS: Record<ImageFramePreset, PresetConfig> = {
  AVATAR_1_1: {
    label: "Profile Photo Frame",
    aspectLabel: "1:1 Circle",
    frameWidth: 280,
    frameHeight: 280,
    exportWidth: 512,
    exportHeight: 512,
    circular: true,
  },
  BANNER_16_10: {
    label: "Institute Banner Frame",
    aspectLabel: "16:10 Landscape",
    frameWidth: 384,
    frameHeight: 240,
    exportWidth: 1280,
    exportHeight: 800,
    circular: false,
  },
};

export async function uploadEditedImage(params: {
  originalFile: File;
  processedBlob: Blob;
  slot: ImageUploadSlot;
}): Promise<UploadedImageSetResponse> {
  const fd = new FormData();
  fd.append("original", params.originalFile, params.originalFile.name);
  const ext = params.processedBlob.type === "image/png" ? "png" : "webp";
  fd.append("processed", params.processedBlob, `${params.slot}.${ext}`);
  fd.append("slot", params.slot);

  const res = await fetch("/api/images/upload", {
    method: "POST",
    body: fd,
  });
  const data = (await res.json().catch(() => ({}))) as Partial<UploadedImageSetResponse> & {
    error?: string;
  };
  if (!res.ok || !data.url || !data.images) {
    throw new Error(data.error || `Image upload failed (HTTP ${res.status}).`);
  }
  return data as UploadedImageSetResponse;
}

export async function deleteUploadedImages(
  urls: (string | null | undefined)[],
): Promise<void> {
  const valid = Array.from(
    new Set(
      urls
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean),
    ),
  );
  if (valid.length === 0) return;

  try {
    await fetch("/api/images/upload", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls: valid }),
    });
  } catch (err) {
    console.error("Failed to delete uploaded images:", err);
  }
}

function getBaseCoverScale(
  naturalW: number,
  naturalH: number,
  rotationDeg: number,
  frameW: number,
  frameH: number,
): number {
  const rotated = Math.abs(rotationDeg % 180) === 90;
  const effW = rotated ? naturalH : naturalW;
  const effH = rotated ? naturalW : naturalH;
  if (!effW || !effH) return 1;
  return Math.max(frameW / effW, frameH / effH);
}

function clampOffset(
  offsetX: number,
  offsetY: number,
  naturalW: number,
  naturalH: number,
  rotationDeg: number,
  zoom: number,
  frameW: number,
  frameH: number,
): { x: number; y: number } {
  const rotated = Math.abs(rotationDeg % 180) === 90;
  const effW = rotated ? naturalH : naturalW;
  const effH = rotated ? naturalW : naturalH;
  const baseScale = getBaseCoverScale(naturalW, naturalH, rotationDeg, frameW, frameH);
  const drawW = effW * baseScale * zoom;
  const drawH = effH * baseScale * zoom;
  const maxX = Math.max(0, (drawW - frameW) / 2);
  const maxY = Math.max(0, (drawH - frameH) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, offsetX)),
    y: Math.max(-maxY, Math.min(maxY, offsetY)),
  };
}

interface ImageEditorModalProps {
  file: File | null;
  preset: ImageFramePreset;
  title?: string;
  uploading?: boolean;
  onCancel: () => void;
  onConfirm: (payload: EditedImagePayload) => void | Promise<void>;
}

export function ImageEditorModal({
  file,
  preset,
  title,
  uploading = false,
  onCancel,
  onConfirm,
}: ImageEditorModalProps) {
  const cfg = PRESETS[preset];
  const objectUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const [trackedFile, setTrackedFile] = useState<File | null>(file);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  if (file !== trackedFile) {
    setTrackedFile(file);
    setNaturalSize({ w: 0, h: 0 });
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setEditorError(null);
  }

  const imgRef = useRef<HTMLImageElement | null>(null);
  const frameHostRef = useRef<HTMLDivElement | null>(null);
  const [hostWidth, setHostWidth] = useState<number>(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (!objectUrl) return;
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  useEffect(() => {
    const el = frameHostRef.current;
    if (!el) return;
    const update = () => {
      setHostWidth(el.clientWidth || 0);
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [file]);

  if (!file || !objectUrl) return null;

  const busy = uploading || exporting;
  const effectiveFrameWidth =
    hostWidth > 0 ? Math.min(cfg.frameWidth, hostWidth) : cfg.frameWidth;
  const effectiveFrameHeight = Math.round(
    effectiveFrameWidth * (cfg.frameHeight / cfg.frameWidth),
  );
  const baseScale = getBaseCoverScale(
    naturalSize.w,
    naturalSize.h,
    rotation,
    effectiveFrameWidth,
    effectiveFrameHeight,
  );
  const displayScale = baseScale * zoom;

  function applyZoom(nextZoom: number) {
    const clampedZoom = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
    setZoom(clampedZoom);
    setOffset((prev) =>
      clampOffset(
        prev.x,
        prev.y,
        naturalSize.w,
        naturalSize.h,
        rotation,
        clampedZoom,
        effectiveFrameWidth,
        effectiveFrameHeight,
      ),
    );
  }

  function applyRotation(delta: number) {
    const nextRotation = (rotation + delta + 360) % 360;
    setRotation(nextRotation);
    setOffset((prev) =>
      clampOffset(
        prev.x,
        prev.y,
        naturalSize.w,
        naturalSize.h,
        nextRotation,
        zoom,
        effectiveFrameWidth,
        effectiveFrameHeight,
      ),
    );
  }

  function handleReset() {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setEditorError(null);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (busy || !naturalSize.w) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const nextX = drag.origX + (e.clientX - drag.startX);
    const nextY = drag.origY + (e.clientY - drag.startY);
    setOffset(
      clampOffset(
        nextX,
        nextY,
        naturalSize.w,
        naturalSize.h,
        rotation,
        zoom,
        effectiveFrameWidth,
        effectiveFrameHeight,
      ),
    );
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (busy || !naturalSize.w) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    applyZoom(zoom + delta);
  }

  async function handleConfirm() {
    if (!file || !imgRef.current || !naturalSize.w) return;
    setEditorError(null);
    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = cfg.exportWidth;
      canvas.height = cfg.exportHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setEditorError("Unable to initialize image canvas in this browser.");
        return;
      }

      const ratioX = cfg.exportWidth / effectiveFrameWidth;
      const ratioY = cfg.exportHeight / effectiveFrameHeight;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(
        canvas.width / 2 + offset.x * ratioX,
        canvas.height / 2 + offset.y * ratioY,
      );
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(displayScale * ratioX, displayScale * ratioY);
      ctx.drawImage(
        imgRef.current,
        -naturalSize.w / 2,
        -naturalSize.h / 2,
        naturalSize.w,
        naturalSize.h,
      );
      ctx.restore();

      const webpBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((blob) => resolve(blob), "image/webp", 0.9),
      );
      const finalBlob =
        webpBlob ??
        (await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((blob) => resolve(blob), "image/png"),
        ));

      if (!finalBlob) {
        setEditorError("Failed to export edited image. Please try again.");
        return;
      }

      await onConfirm({
        originalFile: file,
        processedBlob: finalBlob,
      });
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : "Failed to process image.",
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || cfg.label}
      className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-2.5 sm:p-4 backdrop-blur-xs"
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl sm:p-5 dark:border-slate-700 dark:bg-shell">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-brand dark:text-slate-100">
              {title || cfg.label}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Drag to position, zoom, or rotate inside the {cfg.aspectLabel}{" "}
              frame. We&apos;ll convert and store Original, Processed, WebP, and
              Thumbnail automatically.
            </p>
          </div>
          <button
            aria-label="Close"
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300"
          >
            ✕
          </button>
        </div>

        {/* Interactive Crop / Position Frame */}
        <div ref={frameHostRef} className="mt-4 flex w-full flex-col items-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{
              width: effectiveFrameWidth,
              height: effectiveFrameHeight,
              maxWidth: "100%",
            }}
            className="relative cursor-grab select-none overflow-hidden rounded-xl border border-slate-300 bg-slate-900 touch-none active:cursor-grabbing dark:border-slate-600"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={objectUrl}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
              }}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: naturalSize.w || undefined,
                height: naturalSize.h || undefined,
                maxWidth: "none",
                maxHeight: "none",
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${displayScale})`,
                transformOrigin: "center center",
              }}
              className="pointer-events-none select-none"
            />

            {/* Target frame overlay */}
            {cfg.circular ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90 shadow-[0_0_0_999px_rgba(11,31,58,0.52)]"
              />
            ) : (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 border-2 border-white/80"
              >
                <div className="h-full w-full grid grid-cols-3 grid-rows-3">
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-r border-white/25" />
                  <div className="border-r border-white/25" />
                  <div />
                </div>
              </div>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Drag image to reposition · Scroll or use slider to zoom
          </p>
        </div>

        {/* Controls */}
        <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex items-center gap-3">
            <span className="w-12 text-xs font-bold text-slate-600 dark:text-slate-300">
              Zoom
            </span>
            <button
              aria-label="Zoom out"
              type="button"
              disabled={busy || zoom <= 1}
              onClick={() => applyZoom(zoom - 0.1)}
              className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              −
            </button>
            <input aria-label="Zoom"
              type="range"
              min="1"
              max="3"
              step="0.05"
              disabled={busy}
              value={zoom}
              onChange={(e) => applyZoom(Number(e.target.value))}
              className="flex-1 accent-brand dark:accent-blue-500"
            />
            <button
              aria-label="Zoom in"
              type="button"
              disabled={busy || zoom >= 3}
              onClick={() => applyZoom(zoom + 0.1)}
              className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              +
            </button>
            <span className="w-10 text-right font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
              {zoom.toFixed(1)}x
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Rotate
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => applyRotation(-90)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                ↺ 90°
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => applyRotation(90)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                ↻ 90°
              </button>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleReset}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              Reset
            </button>
          </div>
        </div>

        {editorError && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {editorError}
          </p>
        )}

        <div className="mt-4 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !naturalSize.w}
            onClick={() => void handleConfirm()}
            className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            {busy ? "Processing & Uploading..." : "Confirm & Upload"}
          </button>
        </div>
      </div>
    </div>
  );
}
