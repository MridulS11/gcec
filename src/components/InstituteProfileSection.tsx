"use client";

import { useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { ConfirmDeleteModal } from "./ActionModal";
import {
  extractSectionImageUrls,
  getParagraphBlocks,
  getSectionTypeLabel,
  normalizeCustomSections,
  type InstituteCustomSection,
} from "@/lib/institute-sections";
import {
  deleteUploadedImages,
  ImageEditorModal,
  uploadEditedImage,
  type EditedImagePayload,
} from "./ImageEditorModal";
import { InstitutePageVisualEditor } from "./InstitutePageVisualEditor";
import {
  InstituteSectionContent,
  type ExpenseScholarshipOption,
} from "./InstituteSectionRenderer";

export type { InstituteCustomSection };

interface CoursePreviewItem {
  id: number;
  courseId?: string;
  title: string;
  masterCourseId?: number | null;
  durationYears?: number;
  termType?: string;
  feeAmount?: number | null;
  feeCurrency?: string | null;
}

interface InstituteProfileSectionProps {
  institute: {
    id: number;
    name: string;
    instituteCode: string;
    photoUrl?: string | null;
    description?: string | null;
    website?: string | null;
    registrarPhone?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    pincode?: string | null;
    customSections?: InstituteCustomSection[];
  };
  courses?: CoursePreviewItem[];
  scholarships?: ExpenseScholarshipOption[];
  canEdit: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function InstituteProfileSection({
  institute,
  courses = [],
  scholarships = [],
  canEdit,
  onReload,
  onError,
}: InstituteProfileSectionProps) {
  const [photoUrl, setPhotoUrl] = useState(institute.photoUrl ?? "");
  const [description, setDescription] = useState(institute.description ?? "");
  const [sections, setSections] = useState<InstituteCustomSection[]>(
    normalizeCustomSections(institute.customSections),
  );
  const propSignature = JSON.stringify({
    id: institute.id,
    photoUrl: institute.photoUrl ?? "",
    description: institute.description ?? "",
    customSections: normalizeCustomSections(institute.customSections),
  });
  const [lastPropSignature, setLastPropSignature] = useState(propSignature);
  if (propSignature !== lastPropSignature) {
    setLastPropSignature(propSignature);
    setPhotoUrl(institute.photoUrl ?? "");
    setDescription(institute.description ?? "");
    setSections(normalizeCustomSections(institute.customSections));
  }
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [expandedSectionIds, setExpandedSectionIds] = useState<string[]>([]);
  const [visualEditorOpen, setVisualEditorOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    itemName: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  function toggleSection(id: string) {
    setExpandedSectionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    onError(null);
    setPhotoUploadError(null);
    setLocalError(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoUploadError("Institute image must be a JPG, PNG, or WEBP file.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setPhotoUploadError(`Image "${file.name}" exceeds the 5 MB limit.`);
      return;
    }

    setPendingPhotoFile(file);
  }

  async function handleConfirmPhotoEdit(payload: EditedImagePayload) {
    setUploadingPhoto(true);
    setPhotoUploadError(null);
    setLocalError(null);
    onError(null);
    try {
      const result = await uploadEditedImage({
        originalFile: payload.originalFile,
        processedBlob: payload.processedBlob,
        slot: "institute_banner",
      });
      setPhotoUrl(result.url);
      setPhotoUploadError(null);
      setPendingPhotoFile(null);
      showSnackbar(
        "Image converted to WebP (Original, Processed, WebP & Thumbnail saved). Click Save to publish.",
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to upload institute image.";
      setPhotoUploadError(msg);
      setPendingPhotoFile(null);
      showSnackbar(msg, "error");
    } finally {
      setUploadingPhoto(false);
    }
  }

  function handleAddSection() {
    const newId = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setSections((prev) => [
      ...prev,
      {
        id: newId,
        title: "",
        content: "",
      },
    ]);
    setExpandedSectionIds((prev) => [...prev, newId]);
  }

  function handleUpdateSection(
    id: string,
    field: "title" | "content",
    value: string,
  ) {
    setSections((prev) =>
      prev.map((sec) => (sec.id === id ? { ...sec, [field]: value } : sec)),
    );
  }

  function handleRemoveSection(id: string) {
    const target = sections.find((sec) => sec.id === id);
    if (target) {
      const savedUrls = new Set(
        extractSectionImageUrls(institute.customSections),
      );
      const unsavedUrls = extractSectionImageUrls([target]).filter(
        (u) => !savedUrls.has(u),
      );
      if (unsavedUrls.length > 0) {
        void deleteUploadedImages(unsavedUrls);
      }
    }
    setSections((prev) => prev.filter((sec) => sec.id !== id));
    setExpandedSectionIds((prev) => prev.filter((item) => item !== id));
  }

  function handleMoveSection(index: number, direction: -1 | 1) {
    setSections((prev) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIndex];
      copy[nextIndex] = temp;
      return copy;
    });
  }

  async function saveProfile(): Promise<{ ok: boolean; error?: string }> {
    onError(null);
    setLocalError(null);
    setSuccessMsg(null);

    const cleanedSections: InstituteCustomSection[] = sections
      .map((s) => {
        const type = s.type ?? "PARAGRAPH";
        const cleanedBlocks =
          type === "PARAGRAPH" && Array.isArray(s.blocks)
            ? s.blocks
                .map((b) =>
                  b.kind === "POINTS"
                    ? {
                        ...b,
                        items: b.items.map((p) => p.trim()).filter(Boolean),
                      }
                    : { ...b, text: b.text.trim() },
                )
                .filter((b) =>
                  b.kind === "POINTS" ? b.items.length > 0 : Boolean(b.text),
                )
            : undefined;
        return {
          id: s.id,
          title: s.title.trim(),
          type,
          content: (s.content ?? "").trim(),
          bulletPoints:
            type === "PARAGRAPH" && Array.isArray(s.bulletPoints)
              ? s.bulletPoints.map((p) => p.trim()).filter(Boolean)
              : undefined,
          blocks: cleanedBlocks && cleanedBlocks.length > 0 ? cleanedBlocks : undefined,
          table: type === "TABLE" ? s.table : undefined,
          images: type === "IMAGES" ? s.images : undefined,
          expenseTable:
            type === "EXPENSE_TABLE"
              ? {
                  currency: (s.expenseTable?.currency || "USD")
                    .trim()
                    .toUpperCase(),
                  rows: (s.expenseTable?.rows ?? []).map((r) => ({
                    id: r.id,
                    label: r.label.trim(),
                    amount: Number.isFinite(Number(r.amount))
                      ? Math.max(0, Number(r.amount))
                      : 0,
                    notes: (r.notes ?? "").trim(),
                  })),
                  updatedAt:
                    s.expenseTable?.updatedAt || new Date().toISOString(),
                  note: (s.expenseTable?.note ?? "").trim(),
                }
              : undefined,
        };
      })
      .filter((s) => {
        if (s.type === "EXPENSE_TABLE") return true;
        if (s.title) return true;
        if (s.type === "TABLE") return Boolean(s.table?.headers.length);
        if (s.type === "IMAGES") return Boolean(s.images?.items.length);
        return Boolean(
          s.content ||
            (s.bulletPoints && s.bulletPoints.length > 0) ||
            (s.blocks && s.blocks.length > 0),
        );
      });

    const missingTitle = cleanedSections.find((s) => !s.title);
    if (missingTitle) {
      setExpandedSectionIds((prev) =>
        prev.includes(missingTitle.id) ? prev : [...prev, missingTitle.id],
      );
      const msg = "Every custom section must have a title.";
      setLocalError(msg);
      onError(msg);
      showSnackbar(msg, "error");
      return { ok: false, error: msg };
    }

    const emptyParagraph = cleanedSections.find(
      (s) =>
        s.type === "PARAGRAPH" &&
        !s.content &&
        (!s.bulletPoints || s.bulletPoints.length === 0) &&
        (!s.blocks || s.blocks.length === 0),
    );
    if (emptyParagraph) {
      setExpandedSectionIds((prev) =>
        prev.includes(emptyParagraph.id) ? prev : [...prev, emptyParagraph.id],
      );
      const msg = `Section "${emptyParagraph.title}" needs paragraph text or at least one bullet point.`;
      setLocalError(msg);
      onError(msg);
      showSnackbar(msg, "error");
      return { ok: false, error: msg };
    }

    setSaving(true);
    try {
      const res = await fetch("/api/institute/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: description.trim() || null,
          photoUrl: photoUrl.trim() || null,
          customSections: cleanedSections,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          data.error || `Failed to save institute page (HTTP ${res.status}).`;
        setLocalError(msg);
        onError(msg);
        showSnackbar(msg, "error");
        return { ok: false, error: msg };
      }
      setSections(
        data.institute?.customSections
          ? normalizeCustomSections(data.institute.customSections)
          : cleanedSections,
      );
      setSuccessMsg("Institute page updated successfully.");
      showSnackbar("Institute page updated successfully.");
      await onReload();
      return { ok: true };
    } catch {
      const msg = "Network error while saving institute page. Please try again.";
      setLocalError(msg);
      onError(msg);
      showSnackbar(msg, "error");
      return { ok: false, error: msg };
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await saveProfile();
  }

  return (
    <div className="ui-section p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h3 className="text-base font-bold text-brand">
            Institute Page Information
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Customize the image, description, and custom sections students see
            when exploring {institute.name} ({institute.instituteCode}).
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setVisualEditorOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Open in Editor →
          </button>
        )}
      </div>

      {localError && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {localError}
        </p>
      )}

      {successMsg && (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
          {successMsg}
        </p>
      )}

      <form onSubmit={handleSave} className="mt-5 space-y-6">
        {/* Institute Image */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
          <label htmlFor="field-instituteprofilesection-393" className="block text-xs font-bold text-slate-600 dark:text-slate-300">
            Institute Image / Banner
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {photoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={photoUrl}
                alt={institute.name}
                className="h-24 w-36 shrink-0 rounded-xl border border-slate-300 bg-white object-cover shadow-2xs"
              />
            ) : (
              <div className="flex h-24 w-36 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-400">
                No Image
              </div>
            )}
            {canEdit && (
              <div className="min-w-0 flex-1 space-y-2">
                <input id="field-instituteprofilesection-393"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoUpload}
                  disabled={uploadingPhoto}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                />
                {uploadingPhoto && (
                  <p className="text-xs font-medium text-blue-700">
                    Uploading image...
                  </p>
                )}
                {photoUploadError && (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {photoUploadError}
                  </p>
                )}
                {photoUrl && !uploadingPhoto && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingConfirm({
                        title: "Remove Institute Image",
                        itemName: "the institute banner image",
                        confirmLabel: "Remove Image",
                        onConfirm: () => {
                          const currentUrl = photoUrl.trim();
                          const savedUrl = (institute.photoUrl ?? "").trim();
                          if (currentUrl && currentUrl !== savedUrl) {
                            void deleteUploadedImages([currentUrl]);
                          }
                          setPhotoUrl("");
                        },
                      })
                    }
                    className="text-xs font-semibold text-red-600 hover:underline"
                  >
                    Remove image
                  </button>
                )}
                <p className="text-xs text-slate-500">
                  JPG, PNG, or WEBP up to 5 MB.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Institute Description */}
        <div>
          <label htmlFor="field-instituteprofilesection-461" className="block text-xs font-bold text-slate-600 dark:text-slate-300">
            Description
          </label>
          <textarea id="field-instituteprofilesection-461"
            rows={4}
            maxLength={4000}
            disabled={!canEdit}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Write a clear overview of your institute, accreditation, research strengths, campus facilities, and mission..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Custom Sections */}
        <div className="space-y-3 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-brand">
                Custom Page Sections ({sections.length})
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Add sections like Campus Life, Research Centers, Scholarships,
                Hostels, or Placement Highlights.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={handleAddSection}
                className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
              >
                + Add Section
              </button>
            )}
          </div>

          {sections.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40">
              No custom sections added yet. Click &ldquo;+ Add Section&rdquo; to
              create one for your institute page.
            </p>
          ) : (
            <div className="space-y-3">
              {sections.map((sec, idx) => {
                const isOpen = expandedSectionIds.includes(sec.id);
                return (
                  <div
                    key={sec.id}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/40"
                  >
                    <div className="flex items-center justify-between gap-2 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSection(sec.id)}
                        aria-expanded={isOpen}
                        className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            Section {idx + 1}
                          </span>
                          <span className="shrink-0 rounded-sm bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                            {getSectionTypeLabel(sec)}
                          </span>
                          <span className="truncate text-xs font-bold text-brand dark:text-slate-100">
                            {sec.title.trim() || "Untitled Section"}
                          </span>
                        </div>
                        <svg aria-hidden="true"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${
                            isOpen ? "rotate-180" : ""
                          }`}
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>

                      {canEdit && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            aria-label={`Move section ${idx + 1} up`}
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSection(idx, -1)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            ↑
                          </button>
                          <button
                            aria-label={`Move section ${idx + 1} down`}
                            type="button"
                            disabled={idx === sections.length - 1}
                            onClick={() => handleMoveSection(idx, 1)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                title: "Remove Section",
                                itemName: sec.title.trim() || `Section ${idx + 1}`,
                                confirmLabel: "Remove Section",
                                onConfirm: () => handleRemoveSection(sec.id),
                              })
                            }
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>

                    {isOpen && (
                      <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-700">
                        {(sec.type ?? "PARAGRAPH") === "PARAGRAPH" &&
                        getParagraphBlocks(sec).length <= 1 &&
                        getParagraphBlocks(sec).every(
                          (b) => b.kind === "PARAGRAPH",
                        ) ? (
                          <>
                            <input aria-label="Section title"
                              type="text"
                              disabled={!canEdit}
                              maxLength={120}
                              value={sec.title}
                              onChange={(e) =>
                                handleUpdateSection(
                                  sec.id,
                                  "title",
                                  e.target.value,
                                )
                              }
                              placeholder="Section Title (e.g. Campus Facilities & Hostels)"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />

                            <textarea aria-label="Section details"
                              rows={3}
                              disabled={!canEdit}
                              maxLength={5000}
                              value={sec.content}
                              onChange={(e) =>
                                handleUpdateSection(
                                  sec.id,
                                  "content",
                                  e.target.value,
                                )
                              }
                              placeholder="Write the details for this section..."
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />

                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setVisualEditorOpen(true)}
                                className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                              >
                                Add bullet points, tables, or images in Visual
                                Editor →
                              </button>
                            )}
                          </>
                        ) : (
                          <div className="space-y-3">
                            <InstituteSectionContent
                              section={sec}
                              courses={courses}
                              scholarships={scholarships}
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setVisualEditorOpen(true)}
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                              >
                                Edit this {getSectionTypeLabel(sec)} in Visual
                                Editor →
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="submit"
              disabled={saving || uploadingPhoto}
              className="rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {saving ? "Saving Changes..." : "Save Institute Page"}
            </button>
          </div>
        )}
      </form>

      <ImageEditorModal
        file={pendingPhotoFile}
        preset="BANNER_16_10"
        title="Adjust Institute Banner Image"
        uploading={uploadingPhoto}
        onCancel={() => setPendingPhotoFile(null)}
        onConfirm={handleConfirmPhotoEdit}
      />

      <InstitutePageVisualEditor
        open={visualEditorOpen}
        institute={institute}
        courses={courses}
        scholarships={scholarships}
        photoUrl={photoUrl}
        description={description}
        sections={sections}
        onChangePhotoUrl={setPhotoUrl}
        onChangeDescription={setDescription}
        onChangeSections={setSections}
        onSave={saveProfile}
        saving={saving}
        onClose={() => {
          setPhotoUrl(institute.photoUrl ?? "");
          setDescription(institute.description ?? "");
          setSections(normalizeCustomSections(institute.customSections));
          setLocalError(null);
          setVisualEditorOpen(false);
        }}
      />
      <ConfirmDeleteModal
        open={pendingConfirm !== null}
        title={pendingConfirm?.title || "Confirm Removal"}
        itemName={pendingConfirm?.itemName || ""}
        confirmLabel={pendingConfirm?.confirmLabel || "Remove"}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          pendingConfirm?.onConfirm();
          setPendingConfirm(null);
        }}
      />
    </div>
  );
}
