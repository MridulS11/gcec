"use client";

import { useRef, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { ConfirmDeleteModal } from "./ActionModal";
import {
  MAX_CUSTOM_SECTIONS,
  MAX_EXPENSE_ROWS,
  MAX_GRID_IMAGES,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  extractSectionImageUrls,
  getParagraphBlocks,
  getSectionTypeLabel,
  type ImageCaptionMode,
  type InstituteCustomSection,
  type ParagraphSubBlock,
  type SectionBlockType,
  type TextFormattingStyle,
  type TextSizeScale,
} from "@/lib/institute-sections";
import { COMMON_CURRENCIES } from "@/lib/scholarship-utils";
import {
  deleteUploadedImages,
  ImageEditorModal,
  uploadEditedImage,
  type EditedImagePayload,
} from "./ImageEditorModal";
import {
  InstituteSectionContent,
  type ExpenseScholarshipOption,
} from "./InstituteSectionRenderer";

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

const FONT_SIZE_ORDER: TextSizeScale[] = ["sm", "base", "lg", "xl"];
const FONT_SIZE_LABELS: Record<TextSizeScale, string> = {
  sm: "S",
  base: "M",
  lg: "L",
  xl: "XL",
};

interface InstitutePageVisualEditorProps {
  open: boolean;
  institute: {
    id: number;
    name: string;
    instituteCode: string;
    website?: string | null;
    registrarPhone?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    pincode?: string | null;
  };
  courses?: CoursePreviewItem[];
  scholarships?: ExpenseScholarshipOption[];
  photoUrl: string;
  description: string;
  sections: InstituteCustomSection[];
  onChangePhotoUrl: (url: string) => void;
  onChangeDescription: (desc: string) => void;
  onChangeSections: (sections: InstituteCustomSection[]) => void;
  onSave: () => Promise<{ ok: boolean; error?: string }>;
  saving: boolean;
  onClose: () => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function InstitutePageVisualEditor({
  open,
  institute,
  courses = [],
  scholarships = [],
  photoUrl,
  description,
  sections,
  onChangePhotoUrl,
  onChangeDescription,
  onChangeSections,
  onSave,
  saving,
  onClose,
}: InstitutePageVisualEditorProps) {
  const [previewMode, setPreviewMode] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    itemName: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [editorError, setEditorError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sessionUploadedUrlsRef = useRef<Set<string>>(new Set());
  const [pendingUpload, setPendingUpload] = useState<{
    file: File;
    target: "BANNER" | { sectionId: string };
  } | null>(null);

  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  if (!open) return null;

  const hasExpenseTable = sections.some((s) => s.type === "EXPENSE_TABLE");
  const locationStr = [institute.city, institute.state, institute.country]
    .filter(Boolean)
    .join(", ");

  function addSection(type: SectionBlockType) {
    if (sections.length >= MAX_CUSTOM_SECTIONS) {
      setEditorError(`You can add up to ${MAX_CUSTOM_SECTIONS} sections.`);
      return;
    }
    if (type === "EXPENSE_TABLE" && hasExpenseTable) {
      setEditorError(
        "Only 1 Expense Table section is allowed per institute page.",
      );
      return;
    }
    setEditorError(null);
    const id = makeId("sec");
    if (type === "EXPENSE_TABLE") {
      const defaultCurrency =
        courses.find((c) => c.feeCurrency)?.feeCurrency?.toUpperCase() || "USD";
      onChangeSections([
        ...sections,
        {
          id,
          type: "EXPENSE_TABLE",
          title: "Estimated Annual Expenses",
          content: "",
          expenseTable: {
            currency: defaultCurrency,
            rows: [
              {
                id: makeId("exp"),
                label: "Hostel & Accommodation",
                amount: 0,
                notes: "Annual estimate (1 year)",
              },
            ],
            updatedAt: new Date().toISOString(),
            note: "All figures are estimates for 1 academic year. Tuition is synced automatically from Courses Offered.",
          },
        },
      ]);
    } else if (type === "TABLE") {
      onChangeSections([
        ...sections,
        {
          id,
          type: "TABLE",
          title: "Table Section",
          content: "",
          table: {
            headers: ["Column 1", "Column 2"],
            rows: [["", ""]],
          },
        },
      ]);
    } else if (type === "IMAGES") {
      onChangeSections([
        ...sections,
        {
          id,
          type: "IMAGES",
          title: "Image Gallery",
          content: "",
          images: {
            columns: 2,
            captionMode: "PER_IMAGE",
            gridCaption: "",
            items: [],
          },
        },
      ]);
    } else {
      onChangeSections([
        ...sections,
        {
          id,
          type: "PARAGRAPH",
          title: "Information Section",
          content: "",
          bulletPoints: [],
          blocks: [{ id: makeId("blk"), kind: "PARAGRAPH", text: "" }],
        },
      ]);
    }
  }

  function updateSection(
    id: string,
    updater: (sec: InstituteCustomSection) => InstituteCustomSection,
  ) {
    onChangeSections(sections.map((s) => (s.id === id ? updater(s) : s)));
  }

  function moveSection(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= sections.length) return;
    const copy = [...sections];
    const temp = copy[index];
    copy[index] = copy[nextIndex];
    copy[nextIndex] = temp;
    onChangeSections(copy);
  }

  function removeSection(id: string) {
    const target = sections.find((s) => s.id === id);
    if (target) {
      const unsavedUrls = extractSectionImageUrls([target]).filter((u) =>
        sessionUploadedUrlsRef.current.has(u),
      );
      if (unsavedUrls.length > 0) {
        unsavedUrls.forEach((u) => sessionUploadedUrlsRef.current.delete(u));
        void deleteUploadedImages(unsavedUrls);
      }
    }
    onChangeSections(sections.filter((s) => s.id !== id));
  }

  function handleSelectImageFile(
    e: React.ChangeEvent<HTMLInputElement>,
    target: "BANNER" | { sectionId: string },
  ) {
    const key = target === "BANNER" ? "BANNER" : target.sectionId;
    setUploadErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadErrors((prev) => ({
        ...prev,
        [key]: "Images must be JPG, PNG, or WEBP files.",
      }));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadErrors((prev) => ({
        ...prev,
        [key]: `"${file.name}" exceeds the 5 MB limit.`,
      }));
      return;
    }
    if (target !== "BANNER") {
      const sec = sections.find((s) => s.id === target.sectionId);
      if ((sec?.images?.items.length ?? 0) >= MAX_GRID_IMAGES) {
        setUploadErrors((prev) => ({
          ...prev,
          [key]: `Maximum ${MAX_GRID_IMAGES} images allowed per image grid.`,
        }));
        return;
      }
    }
    setPendingUpload({ file, target });
  }

  async function handleConfirmImageEdit(payload: EditedImagePayload) {
    if (!pendingUpload) return;
    const { target } = pendingUpload;
    const key = target === "BANNER" ? "BANNER" : target.sectionId;
    setUploadingKey(key);
    setUploadErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

    try {
      const slot =
        target === "BANNER" ? "institute_banner" : "institute_section_image";
      const result = await uploadEditedImage({
        originalFile: payload.originalFile,
        processedBlob: payload.processedBlob,
        slot,
      });

      sessionUploadedUrlsRef.current.add(result.url);

      if (target === "BANNER") {
        onChangePhotoUrl(result.url);
        showSnackbar("Banner image processed & updated.");
      } else {
        updateSection(target.sectionId, (sec) => {
          const current = sec.images ?? {
            columns: 2 as const,
            captionMode: "PER_IMAGE" as ImageCaptionMode,
            gridCaption: "",
            items: [],
          };
          if (current.items.length >= MAX_GRID_IMAGES) return sec;
          return {
            ...sec,
            type: "IMAGES",
            images: {
              ...current,
              items: [
                ...current.items,
                { id: makeId("img"), url: result.url, caption: "" },
              ],
            },
          };
        });
        showSnackbar("Section image processed & added to grid.");
      }
      setPendingUpload(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Image upload failed.";
      setUploadErrors((prev) => ({ ...prev, [key]: msg }));
      setPendingUpload(null);
      showSnackbar(msg, "error");
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleSaveClick() {
    setEditorError(null);
    const result = await onSave();
    if (!result.ok) {
      setEditorError(result.error || "Failed to save institute page.");
      canvasRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      sessionUploadedUrlsRef.current.clear();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Institute Landing Page Visual Editor"
      className="fixed inset-0 z-40 flex h-[100dvh] flex-col bg-slate-100 dark:bg-canvas"
    >
      {/* Sticky Top Editor Toolbar */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-3 py-2.5 shadow-xs sm:gap-3 sm:px-5 sm:py-3 dark:border-slate-800 dark:bg-shell">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800 border border-blue-200 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300">
            Visual Page Editor
          </span>
          <h2 className="text-sm font-bold text-brand dark:text-slate-100">
            {institute.name}{" "}
            <span className="font-mono text-xs font-medium text-slate-500">
              ({institute.instituteCode})
            </span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="ui-tabs inline-flex flex-wrap">
            <button
              type="button"
              onClick={() => setPreviewMode(false)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                !previewMode
                  ? "bg-brand text-white dark:bg-blue-600"
                  : "text-slate-600 hover:text-brand dark:text-slate-300"
              }`}
            >
              Edit Mode
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode(true)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                previewMode
                  ? "bg-brand text-white dark:bg-blue-600"
                  : "text-slate-600 hover:text-brand dark:text-slate-300"
              }`}
            >
              Student Preview
            </button>
          </div>

          <button
            type="button"
            disabled={saving || uploadingKey !== null}
            onClick={() => void handleSaveClick()}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save & Publish"}
          </button>

          <button
            type="button"
            disabled={saving || uploadingKey !== null}
            onClick={() => setConfirmDiscardOpen(true)}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Close
          </button>
        </div>
      </div>

      {/* Scrollable Landing Page Canvas */}
      <div
        ref={canvasRef}
        className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6"
      >
        <div className="mx-auto w-full max-w-5xl space-y-6">
          {editorError && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {editorError}
            </p>
          )}

          {/* Hero / General Info Card (Exact Student View Layout) */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-shell">
            <div className="grid gap-0 md:grid-cols-[320px_1fr]">
              <div className="relative aspect-[16/10] w-full bg-slate-100 md:aspect-auto md:min-h-[240px] dark:bg-slate-900">
                {photoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={photoUrl}
                    alt={institute.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-mono text-lg font-bold text-slate-400">
                    {institute.instituteCode}
                  </div>
                )}

                {!previewMode && (
                  <div className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] space-y-1.5">
                    <label className="inline-block cursor-pointer rounded-lg bg-brand/90 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand">
                      {uploadingKey === "BANNER"
                        ? "Uploading..."
                        : photoUrl
                          ? "Change Banner"
                          : "Upload Banner"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={uploadingKey !== null}
                        onChange={(e) => handleSelectImageFile(e, "BANNER")}
                      />
                    </label>
                    {uploadErrors.BANNER && (
                      <p className="rounded-md bg-red-600/95 px-2.5 py-1 text-xs font-medium text-white shadow-sm">
                        {uploadErrors.BANNER}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between p-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-800">
                      {institute.instituteCode}
                    </span>
                    <span className="rounded-sm border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      Validated Partner
                    </span>
                  </div>

                  <h1 className="font-display mt-3 text-2xl font-semibold text-brand sm:text-3xl dark:text-slate-100">
                    {institute.name}
                  </h1>

                  {locationStr && (
                    <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
                      {locationStr}
                      {institute.pincode ? ` · ${institute.pincode}` : ""}
                    </p>
                  )}

                  {previewMode ? (
                    <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {description ||
                        "No detailed description has been added by this institute yet."}
                    </p>
                  ) : (
                    <textarea aria-label="Institute overview"
                      rows={4}
                      maxLength={4000}
                      value={description}
                      onChange={(e) => onChangeDescription(e.target.value)}
                      placeholder="Write your institute overview, accreditation, strengths, and mission..."
                      className="mt-4 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  )}
                </div>

                <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  {institute.address && (
                    <span>
                      <strong className="text-brand dark:text-slate-200">
                        Address:
                      </strong>{" "}
                      {institute.address}
                    </span>
                  )}
                  {institute.registrarPhone && (
                    <span>
                      <strong className="text-brand dark:text-slate-200">
                        Registrar:
                      </strong>{" "}
                      {institute.registrarPhone}
                    </span>
                  )}
                  {institute.website && (
                    <span>
                      <strong className="text-brand dark:text-slate-200">
                        Website:
                      </strong>{" "}
                      {institute.website}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Eligible Scholarships Preview Band */}
          <div className="ui-section ui-section-warn p-5">
            <h3 className="font-display text-base font-semibold text-brand dark:text-amber-200">
              Eligible Scholarships
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-amber-100/70">
              Scholarships linked to your institute by A2A appear automatically
              in this top slot beneath General Information.
            </p>
          </div>

          {/* Custom Page Sections */}
          <div className={previewMode ? "space-y-10 py-2" : "space-y-4"}>
            {sections.length === 0 ? (
              <div className="ui-section p-8 text-center text-xs text-slate-500">
                No custom sections added yet. Use the component toolbar below to
                add a Paragraph / Points block, a customizable Table, or an
                Image Grid (up to 8 images).
              </div>
            ) : (
              sections.map((sec, idx) => {
                const secType = sec.type ?? "PARAGRAPH";

                if (previewMode) {
                  return (
                    <section
                      key={sec.id}
                      className="space-y-3 border-t border-slate-200/80 pt-8 first:border-t-0 first:pt-0 dark:border-slate-800"
                    >
                      <h3 className="font-display text-2xl font-semibold tracking-tight text-brand dark:text-slate-100">
                        {sec.title.trim() || `Untitled Section ${idx + 1}`}
                      </h3>
                      <InstituteSectionContent
                        section={sec}
                        courses={courses}
                        scholarships={scholarships}
                      />
                    </section>
                  );
                }

                return (
                  <div
                    key={sec.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-700 dark:bg-shell"
                  >
                    {/* Section Controls Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          Section {idx + 1}
                        </span>
                        <span className="rounded-sm bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                          {getSectionTypeLabel(sec)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSection(idx, -1)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          ↑ Up
                        </button>
                        <button
                          type="button"
                          disabled={idx === sections.length - 1}
                          onClick={() => moveSection(idx, 1)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          ↓ Down
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: "Remove Section",
                              itemName: sec.title.trim() || `Section ${idx + 1}`,
                              confirmLabel: "Remove Section",
                              onConfirm: () => removeSection(sec.id),
                            })
                          }
                          className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4 p-5">
                      <input aria-label="Section title"
                        type="text"
                        maxLength={120}
                        value={sec.title}
                        onChange={(e) =>
                          updateSection(sec.id, (s) => ({
                            ...s,
                            title: e.target.value,
                          }))
                        }
                        placeholder="Section Title (e.g. Campus Facilities, Fee Breakdown, Photo Gallery)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-brand focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />

                      {/* INTERLEAVED PARAGRAPH & BULLET POINTS EDITOR */}
                      {secType === "PARAGRAPH" && (() => {
                        const rawBlocks = getParagraphBlocks(sec);
                        const blocks: ParagraphSubBlock[] =
                          rawBlocks.length > 0
                            ? rawBlocks
                            : [
                                {
                                  id: `${sec.id}-para-0`,
                                  kind: "PARAGRAPH",
                                  text: "",
                                },
                              ];

                        const applyBlocks = (nextBlocks: ParagraphSubBlock[]) => {
                          const firstPara = nextBlocks.find(
                            (b) => b.kind === "PARAGRAPH",
                          );
                          const allPoints = nextBlocks.flatMap((b) =>
                            b.kind === "POINTS" ? b.items : [],
                          );
                          updateSection(sec.id, (s) => ({
                            ...s,
                            blocks: nextBlocks,
                            content:
                              firstPara && firstPara.kind === "PARAGRAPH"
                                ? firstPara.text
                                : "",
                            bulletPoints: allPoints,
                          }));
                        };

                        return (
                          <div className="space-y-3">
                            {blocks.map((block, bIdx) => (
                              <div
                                key={block.id}
                                className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-2 dark:border-slate-800">
                                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                    {block.kind === "POINTS"
                                      ? `Bullet Points (${block.items.length})`
                                      : "Paragraph"}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {(() => {
                                      const curStyle: TextFormattingStyle =
                                        block.style ?? {};
                                      const curSize: TextSizeScale =
                                        curStyle.fontSize ?? "sm";
                                      const sizeIdx =
                                        FONT_SIZE_ORDER.indexOf(curSize);

                                      const updateStyle = (
                                        patch: Partial<TextFormattingStyle>,
                                      ) => {
                                        applyBlocks(
                                          blocks.map((b, i) =>
                                            i === bIdx
                                              ? {
                                                  ...b,
                                                  style: {
                                                    ...(b.style ?? {}),
                                                    ...patch,
                                                  },
                                                }
                                              : b,
                                          ),
                                        );
                                      };

                                      const applyInlineOrBlockFormat = (
                                        marker: "**" | "*" | "__",
                                        styleKey: "bold" | "italic" | "underline",
                                      ) => {
                                        if (block.kind === "PARAGRAPH") {
                                          const el =
                                            textareaRefs.current[block.id];
                                          if (
                                            el &&
                                            el.selectionStart !== el.selectionEnd
                                          ) {
                                            const start = el.selectionStart;
                                            const end = el.selectionEnd;
                                            const selected = block.text.slice(
                                              start,
                                              end,
                                            );
                                            const nextText =
                                              block.text.slice(0, start) +
                                              marker +
                                              selected +
                                              marker +
                                              block.text.slice(end);
                                            applyBlocks(
                                              blocks.map((b, i) =>
                                                i === bIdx &&
                                                b.kind === "PARAGRAPH"
                                                  ? { ...b, text: nextText }
                                                  : b,
                                              ),
                                            );
                                            return;
                                          }
                                        }
                                        updateStyle({
                                          [styleKey]: !curStyle[styleKey],
                                        });
                                      };

                                      return (
                                        <div className="mr-1.5 inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
                                          <button
                                            type="button"
                                            title="Decrease font size"
                                            disabled={sizeIdx <= 0}
                                            onClick={() =>
                                              updateStyle({
                                                fontSize:
                                                  FONT_SIZE_ORDER[
                                                    Math.max(0, sizeIdx - 1)
                                                  ],
                                              })
                                            }
                                            className="rounded px-1.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-200 dark:hover:bg-slate-700"
                                          >
                                            A-
                                          </button>
                                          <span className="px-1 text-xs font-bold text-slate-400">
                                            {FONT_SIZE_LABELS[curSize]}
                                          </span>
                                          <button
                                            type="button"
                                            title="Increase font size"
                                            disabled={
                                              sizeIdx >=
                                              FONT_SIZE_ORDER.length - 1
                                            }
                                            onClick={() =>
                                              updateStyle({
                                                fontSize:
                                                  FONT_SIZE_ORDER[
                                                    Math.min(
                                                      FONT_SIZE_ORDER.length - 1,
                                                      sizeIdx + 1,
                                                    )
                                                  ],
                                              })
                                            }
                                            className="rounded px-1.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-200 dark:hover:bg-slate-700"
                                          >
                                            A+
                                          </button>
                                          <span className="mx-0.5 h-3 w-px bg-slate-200 dark:bg-slate-700" />
                                          <button
                                            type="button"
                                            title="Bold (select text or toggle block)"
                                            onClick={() =>
                                              applyInlineOrBlockFormat(
                                                "**",
                                                "bold",
                                              )
                                            }
                                            className={`rounded px-1.5 py-0.5 text-xs font-black transition-colors ${
                                              curStyle.bold
                                                ? "bg-brand text-white dark:bg-blue-600"
                                                : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                                            }`}
                                          >
                                            B
                                          </button>
                                          <button
                                            type="button"
                                            title="Italic (select text or toggle block)"
                                            onClick={() =>
                                              applyInlineOrBlockFormat(
                                                "*",
                                                "italic",
                                              )
                                            }
                                            className={`rounded px-1.5 py-0.5 text-xs font-semibold italic transition-colors ${
                                              curStyle.italic
                                                ? "bg-brand text-white dark:bg-blue-600"
                                                : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                                            }`}
                                          >
                                            I
                                          </button>
                                          <button
                                            type="button"
                                            title="Underline (select text or toggle block)"
                                            onClick={() =>
                                              applyInlineOrBlockFormat(
                                                "__",
                                                "underline",
                                              )
                                            }
                                            className={`rounded px-1.5 py-0.5 text-xs font-semibold underline transition-colors ${
                                              curStyle.underline
                                                ? "bg-brand text-white dark:bg-blue-600"
                                                : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                                            }`}
                                          >
                                            U
                                          </button>
                                        </div>
                                      );
                                    })()}
                                    <button
                                      type="button"
                                      disabled={bIdx === 0}
                                      onClick={() => {
                                        const copy = [...blocks];
                                        const tmp = copy[bIdx];
                                        copy[bIdx] = copy[bIdx - 1];
                                        copy[bIdx - 1] = tmp;
                                        applyBlocks(copy);
                                      }}
                                      title="Move up"
                                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                      ↑
                                    </button>
                                    <button
                                      type="button"
                                      disabled={bIdx === blocks.length - 1}
                                      onClick={() => {
                                        const copy = [...blocks];
                                        const tmp = copy[bIdx];
                                        copy[bIdx] = copy[bIdx + 1];
                                        copy[bIdx + 1] = tmp;
                                        applyBlocks(copy);
                                      }}
                                      title="Move down"
                                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                      ↓
                                    </button>
                                    {blocks.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPendingConfirm({
                                            title:
                                              block.kind === "POINTS"
                                                ? "Remove Bullet Points Block"
                                                : "Remove Paragraph Block",
                                            itemName:
                                              block.kind === "POINTS"
                                                ? `bullet points block (${block.items.length} point${block.items.length === 1 ? "" : "s"})`
                                                : "this paragraph block",
                                            confirmLabel: "Remove Block",
                                            onConfirm: () =>
                                              applyBlocks(
                                                blocks.filter(
                                                  (_, i) => i !== bIdx,
                                                ),
                                              ),
                                          })
                                        }
                                        className="rounded border border-red-200 bg-white px-2 py-0.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                                      >
                                        Remove
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="p-3">
                                  {block.kind === "PARAGRAPH" ? (
                                    <textarea aria-label="Paragraph text"
                                      ref={(el) => {
                                        textareaRefs.current[block.id] = el;
                                      }}
                                      rows={3}
                                      maxLength={5000}
                                      value={block.text}
                                      onChange={(e) =>
                                        applyBlocks(
                                          blocks.map((b, i) =>
                                            i === bIdx &&
                                            b.kind === "PARAGRAPH"
                                              ? { ...b, text: e.target.value }
                                              : b,
                                          ),
                                        )
                                      }
                                      placeholder="Write paragraph text... (Tip: highlight text and click B / I / U to format inline)"
                                      className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${
                                        block.style?.fontSize === "xl"
                                          ? "text-lg"
                                          : block.style?.fontSize === "lg"
                                            ? "text-base"
                                            : block.style?.fontSize === "base"
                                              ? "text-sm"
                                              : "text-xs"
                                      } ${block.style?.bold ? "font-bold" : ""} ${block.style?.italic ? "italic" : ""} ${block.style?.underline ? "underline underline-offset-2" : ""}`}
                                    />
                                  ) : (
                                    <div className="space-y-2">
                                      {block.items.map((pt, ptIdx) => (
                                        <div
                                          key={ptIdx}
                                          className="flex items-center gap-2"
                                        >
                                          <span className="text-sm font-bold text-slate-400">
                                            •
                                          </span>
                                          <input aria-label={`Point ${ptIdx + 1}`}
                                            type="text"
                                            maxLength={500}
                                            value={pt}
                                            onChange={(e) =>
                                              applyBlocks(
                                                blocks.map((b, i) => {
                                                  if (
                                                    i !== bIdx ||
                                                    b.kind !== "POINTS"
                                                  ) {
                                                    return b;
                                                  }
                                                  const nextItems = [
                                                    ...b.items,
                                                  ];
                                                  nextItems[ptIdx] =
                                                    e.target.value;
                                                  return {
                                                    ...b,
                                                    items: nextItems,
                                                  };
                                                }),
                                              )
                                            }
                                            placeholder={`Point ${ptIdx + 1}`}
                                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                          />
                                          {block.items.length > 1 && (
                                            <button
                                              aria-label={`Remove point ${ptIdx + 1}`}
                                              type="button"
                                              onClick={() =>
                                                setPendingConfirm({
                                                  title: "Remove Bullet Point",
                                                  itemName:
                                                    pt.trim() ||
                                                    `Point ${ptIdx + 1}`,
                                                  confirmLabel: "Remove Point",
                                                  onConfirm: () =>
                                                    applyBlocks(
                                                      blocks.map((b, i) =>
                                                        i === bIdx &&
                                                        b.kind === "POINTS"
                                                          ? {
                                                              ...b,
                                                              items:
                                                                b.items.filter(
                                                                  (_, pi) =>
                                                                    pi !==
                                                                    ptIdx,
                                                                ),
                                                            }
                                                          : b,
                                                      ),
                                                    ),
                                                })
                                              }
                                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800"
                                            >
                                              ✕
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          applyBlocks(
                                            blocks.map((b, i) =>
                                              i === bIdx && b.kind === "POINTS"
                                                ? {
                                                    ...b,
                                                    items: [...b.items, ""],
                                                  }
                                                : b,
                                            ),
                                          )
                                        }
                                        className="text-xs font-bold text-blue-700 hover:underline dark:text-blue-400"
                                      >
                                        + Add Point
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={blocks.length >= 30}
                                onClick={() =>
                                  applyBlocks([
                                    ...blocks,
                                    {
                                      id: makeId("blk"),
                                      kind: "PARAGRAPH",
                                      text: "",
                                    },
                                  ])
                                }
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-40 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                              >
                                + Add Paragraph
                              </button>
                              <button
                                type="button"
                                disabled={blocks.length >= 30}
                                onClick={() =>
                                  applyBlocks([
                                    ...blocks,
                                    {
                                      id: makeId("blk"),
                                      kind: "POINTS",
                                      items: [""],
                                    },
                                  ])
                                }
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-40 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                              >
                                + Add Points
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {/* EXPENSE TABLE EDITOR (MAX 1) */}
                      {secType === "EXPENSE_TABLE" && (() => {
                        const et = sec.expenseTable ?? {
                          currency: "USD",
                          rows: [],
                          updatedAt: new Date().toISOString(),
                          note: "",
                        };
                        const updateExpense = (
                          next: Partial<typeof et>,
                        ) => {
                          updateSection(sec.id, (s) => ({
                            ...s,
                            expenseTable: {
                              ...et,
                              ...next,
                              updatedAt: new Date().toISOString(),
                            },
                          }));
                        };
                        const updatedLabel = et.updatedAt
                          ? (() => {
                              const dt = new Date(et.updatedAt);
                              return Number.isNaN(dt.getTime())
                                ? et.updatedAt
                                : dt.toLocaleString();
                            })()
                          : "Not saved yet";

                        return (
                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                              <span>
                                <strong>Important:</strong> All expense amounts
                                below should be considered for{" "}
                                <strong>1 full academic year</strong>. Annual
                                tuition is calculated automatically from each
                                course&apos;s per-sem/tri fee.
                              </span>
                              <span className="shrink-0 rounded-sm bg-white/80 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                Last updated: {updatedLabel}
                              </span>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-3">
                              <div>
                                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                                  Expense Currency
                                </label>
                                <select aria-label="Expense Currency"
                                  value={et.currency || "USD"}
                                  onChange={(e) =>
                                    updateExpense({ currency: e.target.value })
                                  }
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                >
                                  {COMMON_CURRENCIES.map((cur) => (
                                    <option key={cur} value={cur}>
                                      {cur}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="sm:col-span-2">
                                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                                  Optional Intro Text
                                </label>
                                <input aria-label="Intro text (optional)"
                                  type="text"
                                  maxLength={400}
                                  value={sec.content}
                                  onChange={(e) =>
                                    updateSection(sec.id, (s) => ({
                                      ...s,
                                      content: e.target.value,
                                    }))
                                  }
                                  placeholder="e.g. Compare your annual living and tuition expenses before and after scholarship..."
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                                />
                              </div>
                            </div>

                            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/40">
                              <div className="flex items-center justify-between">
                                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                  Annual Expense Items ({et.rows.length}/
                                  {MAX_EXPENSE_ROWS})
                                </p>
                                <button
                                  type="button"
                                  disabled={et.rows.length >= MAX_EXPENSE_ROWS}
                                  onClick={() =>
                                    updateExpense({
                                      rows: [
                                        ...et.rows,
                                        {
                                          id: makeId("exp"),
                                          label: "",
                                          amount: 0,
                                          notes: "",
                                        },
                                      ],
                                    })
                                  }
                                  className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-40 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-300"
                                >
                                  + Add Expense Row
                                </button>
                              </div>

                              {et.rows.length === 0 ? (
                                <p className="py-3 text-center text-xs text-slate-500">
                                  No extra annual expenses added yet. Only course
                                  tuition will be shown in the calculator.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {et.rows.map((row, rIdx) => (
                                    <div
                                      key={row.id}
                                      className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-[1.5fr_140px_1.5fr_auto] dark:border-slate-700 dark:bg-slate-900"
                                    >
                                      <input aria-label="Expense name"
                                        type="text"
                                        maxLength={160}
                                        value={row.label}
                                        onChange={(e) =>
                                          updateExpense({
                                            rows: et.rows.map((item, i) =>
                                              i === rIdx
                                                ? { ...item, label: e.target.value }
                                                : item,
                                            ),
                                          })
                                        }
                                        placeholder="Expense name (e.g. Hostel)"
                                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                                      />
                                      <input aria-label="Annual cost"
                                        type="text"
                                        inputMode="decimal"
                                        value={
                                          row.amount === 0
                                            ? ""
                                            : String(row.amount)
                                        }
                                        onChange={(e) => {
                                          const cleaned = e.target.value
                                            .replace(/[^0-9.]/g, "")
                                            .replace(/(\..*)\./g, "$1");
                                          const parsed = Number(cleaned);
                                          updateExpense({
                                            rows: et.rows.map((item, i) =>
                                              i === rIdx
                                                ? {
                                                    ...item,
                                                    amount:
                                                      cleaned === "" ||
                                                      !Number.isFinite(parsed)
                                                        ? 0
                                                        : Math.max(0, parsed),
                                                  }
                                                : item,
                                            ),
                                          });
                                        }}
                                        placeholder="Annual cost"
                                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                                      />
                                      <input aria-label="Notes (optional)"
                                        type="text"
                                        maxLength={300}
                                        value={row.notes ?? ""}
                                        onChange={(e) =>
                                          updateExpense({
                                            rows: et.rows.map((item, i) =>
                                              i === rIdx
                                                ? { ...item, notes: e.target.value }
                                                : item,
                                            ),
                                          })
                                        }
                                        placeholder="Notes (optional)"
                                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                                      />
                                      <button
                                        aria-label={`Remove expense row ${rIdx + 1}`}
                                        type="button"
                                        onClick={() =>
                                          setPendingConfirm({
                                            title: "Remove Expense Row",
                                            itemName:
                                              row.label.trim() ||
                                              `Expense row ${rIdx + 1}`,
                                            confirmLabel: "Remove Row",
                                            onConfirm: () =>
                                              updateExpense({
                                                rows: et.rows.filter(
                                                  (_, i) => i !== rIdx,
                                                ),
                                              }),
                                          })
                                        }
                                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-800 dark:text-red-400"
                                      >
                                        ✕
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                                Footer Note (Optional)
                              </label>
                              <input aria-label="Footer Note (Optional)"
                                type="text"
                                maxLength={500}
                                value={et.note ?? ""}
                                onChange={(e) =>
                                  updateExpense({ note: e.target.value })
                                }
                                placeholder="e.g. Estimates exclude optional travel and personal expenses."
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                          </div>
                        );
                      })()}

                      {/* TABLE EDITOR */}
                      {secType === "TABLE" && (() => {
                        const headers = sec.table?.headers ?? [
                          "Column 1",
                          "Column 2",
                        ];
                        const rows = sec.table?.rows ?? [["" , ""]];
                        const fullWidthRows = sec.table?.fullWidthRows ?? [];
                        const fullWidthSet = new Set(fullWidthRows);

                        return (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={headers.length >= MAX_TABLE_COLUMNS}
                                onClick={() =>
                                  updateSection(sec.id, (s) => {
                                    const cur = s.table ?? {
                                      headers: ["Column 1"],
                                      rows: [[""]],
                                    };
                                    return {
                                      ...s,
                                      table: {
                                        ...cur,
                                        headers: [
                                          ...cur.headers,
                                          `Column ${cur.headers.length + 1}`,
                                        ],
                                        rows: cur.rows.map((r) => [...r, ""]),
                                      },
                                    };
                                  })
                                }
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-40"
                              >
                                + Add Column ({headers.length}/{MAX_TABLE_COLUMNS})
                              </button>
                              <button
                                type="button"
                                disabled={rows.length >= MAX_TABLE_ROWS}
                                onClick={() =>
                                  updateSection(sec.id, (s) => {
                                    const cur = s.table ?? {
                                      headers: ["Column 1", "Column 2"],
                                      rows: [],
                                    };
                                    return {
                                      ...s,
                                      table: {
                                        ...cur,
                                        headers: cur.headers,
                                        rows: [
                                          ...cur.rows,
                                          cur.headers.map(() => ""),
                                        ],
                                      },
                                    };
                                  })
                                }
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-40"
                              >
                                + Add Row ({rows.length}/{MAX_TABLE_ROWS})
                              </button>
                              <button
                                type="button"
                                disabled={rows.length >= MAX_TABLE_ROWS}
                                onClick={() =>
                                  updateSection(sec.id, (s) => {
                                    const cur = s.table ?? {
                                      headers: ["Column 1", "Column 2"],
                                      rows: [],
                                    };
                                    const newRowIdx = cur.rows.length;
                                    const prevFw = cur.fullWidthRows ?? [];
                                    return {
                                      ...s,
                                      table: {
                                        ...cur,
                                        headers: cur.headers,
                                        rows: [
                                          ...cur.rows,
                                          cur.headers.map(() => ""),
                                        ],
                                        fullWidthRows: [...prevFw, newRowIdx],
                                      },
                                    };
                                  })
                                }
                                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                              >
                                + Add Single-Column Row
                              </button>
                            </div>

                            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                              <table className="w-full border-collapse text-xs">
                                <thead>
                                  <tr className="bg-slate-100 dark:bg-slate-800">
                                    {headers.map((h, colIdx) => (
                                      <th
                                        key={colIdx}
                                        className="min-w-[140px] border-b border-r border-slate-200 p-2 last:border-r-0 dark:border-slate-700"
                                      >
                                        <div className="flex items-center gap-1">
                                          <input aria-label={`Header ${colIdx + 1}`}
                                            type="text"
                                            maxLength={120}
                                            value={h}
                                            onChange={(e) =>
                                              updateSection(sec.id, (s) => {
                                                const cur = s.table ?? {
                                                  headers,
                                                  rows,
                                                };
                                                const nextHeaders = [...cur.headers];
                                                nextHeaders[colIdx] =
                                                  e.target.value;
                                                return {
                                                  ...s,
                                                  table: {
                                                    ...cur,
                                                    headers: nextHeaders,
                                                    rows: cur.rows,
                                                  },
                                                };
                                              })
                                            }
                                            placeholder={`Header ${colIdx + 1}`}
                                            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-bold text-brand focus:border-blue-600 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                          />
                                          {headers.length > 1 && (
                                            <button
                                              type="button"
                                              title="Remove column"
                                              onClick={() =>
                                                setPendingConfirm({
                                                  title: "Remove Table Column",
                                                  itemName:
                                                    h.trim() ||
                                                    `Column ${colIdx + 1}`,
                                                  confirmLabel: "Remove Column",
                                                  onConfirm: () =>
                                                    updateSection(
                                                      sec.id,
                                                      (s) => {
                                                        const cur = s.table ?? {
                                                          headers,
                                                          rows,
                                                        };
                                                        return {
                                                          ...s,
                                                          table: {
                                                            ...cur,
                                                            headers:
                                                              cur.headers.filter(
                                                                (_, i) =>
                                                                  i !== colIdx,
                                                              ),
                                                            rows: cur.rows.map(
                                                              (r) =>
                                                                r.filter(
                                                                  (_, i) =>
                                                                    i !==
                                                                    colIdx,
                                                                ),
                                                            ),
                                                          },
                                                        };
                                                      },
                                                    ),
                                                })
                                              }
                                              className="shrink-0 rounded px-1.5 py-1 text-xs text-red-600 hover:bg-red-50"
                                            >
                                              ✕
                                            </button>
                                          )}
                                        </div>
                                      </th>
                                    ))}
                                    <th className="w-10 border-b border-slate-200 p-2 dark:border-slate-700" />
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((row, rowIdx) => {
                                    const isFullWidth = fullWidthSet.has(rowIdx);
                                    return (
                                    <tr key={rowIdx}>
                                      {isFullWidth ? (
                                        <td
                                          colSpan={headers.length}
                                          className="border-b border-r border-slate-200 bg-amber-50/40 p-1.5 dark:border-slate-700 dark:bg-amber-950/20"
                                        >
                                          <div className="flex items-center gap-2">
                                            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                                              1-Col
                                            </span>
                                            <input aria-label="Full-width row text"
                                              type="text"
                                              maxLength={500}
                                              value={row[0] ?? ""}
                                              onChange={(e) =>
                                                updateSection(sec.id, (s) => {
                                                  const cur = s.table ?? {
                                                    headers,
                                                    rows,
                                                  };
                                                  const nextRows = cur.rows.map(
                                                    (r, ri) =>
                                                      ri === rowIdx
                                                        ? headers.map(
                                                            (__, ci) =>
                                                              ci === 0
                                                                ? e.target.value
                                                                : "",
                                                          )
                                                        : r,
                                                  );
                                                  return {
                                                    ...s,
                                                    table: {
                                                      ...cur,
                                                      headers: cur.headers,
                                                      rows: nextRows,
                                                    },
                                                  };
                                                })
                                              }
                                              placeholder="Single-column row (e.g. category header or full-width note)..."
                                              className="w-full rounded-md border border-amber-200 bg-white px-2.5 py-1 font-semibold text-brand focus:border-blue-600 focus:outline-none dark:border-amber-800 dark:bg-slate-900 dark:text-slate-100"
                                            />
                                          </div>
                                        </td>
                                      ) : (
                                      headers.map((_, colIdx) => (
                                        <td
                                          key={colIdx}
                                          className="border-b border-r border-slate-200 p-1.5 dark:border-slate-700"
                                        >
                                          <input aria-label="Cell value"
                                            type="text"
                                            maxLength={500}
                                            value={row[colIdx] ?? ""}
                                            onChange={(e) =>
                                              updateSection(sec.id, (s) => {
                                                const cur = s.table ?? {
                                                  headers,
                                                  rows,
                                                };
                                                const nextRows = cur.rows.map(
                                                  (r, ri) =>
                                                    ri === rowIdx
                                                      ? headers.map((__, ci) =>
                                                          ci === colIdx
                                                            ? e.target.value
                                                            : (r[ci] ?? ""),
                                                        )
                                                      : r,
                                                );
                                                return {
                                                  ...s,
                                                  table: {
                                                    ...cur,
                                                    headers: cur.headers,
                                                    rows: nextRows,
                                                  },
                                                };
                                              })
                                            }
                                            placeholder="Value"
                                            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                          />
                                        </td>
                                      ))
                                      )}
                                      <td className="border-b border-slate-200 p-1.5 text-center dark:border-slate-700">
                                        {rows.length > 1 && (
                                          <button
                                            type="button"
                                            title="Remove row"
                                            onClick={() =>
                                              setPendingConfirm({
                                                title: "Remove Table Row",
                                                itemName: `Row ${rowIdx + 1}`,
                                                confirmLabel: "Remove Row",
                                                onConfirm: () =>
                                                  updateSection(sec.id, (s) => {
                                                    const cur = s.table ?? {
                                                      headers,
                                                      rows,
                                                    };
                                                    const nextFw = (
                                                      cur.fullWidthRows ?? []
                                                    )
                                                      .filter(
                                                        (i) => i !== rowIdx,
                                                      )
                                                      .map((i) =>
                                                        i > rowIdx ? i - 1 : i,
                                                      );
                                                    return {
                                                      ...s,
                                                      table: {
                                                        headers: cur.headers,
                                                        rows: cur.rows.filter(
                                                          (_, ri) =>
                                                            ri !== rowIdx,
                                                        ),
                                                        ...(nextFw.length > 0
                                                          ? {
                                                              fullWidthRows:
                                                                nextFw,
                                                            }
                                                          : {}),
                                                      },
                                                    };
                                                  }),
                                              })
                                            }
                                            className="rounded px-1.5 py-1 text-xs text-red-600 hover:bg-red-50"
                                          >
                                            ✕
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })()}

                      {/* IMAGES & IMAGE GRID EDITOR (UP TO 8 IMAGES) */}
                      {secType === "IMAGES" && (() => {
                        const imgBlock = sec.images ?? {
                          columns: 2 as const,
                          captionMode: "PER_IMAGE" as ImageCaptionMode,
                          gridCaption: "",
                          items: [],
                        };
                        const showPerImage =
                          imgBlock.captionMode === "PER_IMAGE" ||
                          imgBlock.captionMode === "BOTH";
                        const showPerGrid =
                          imgBlock.captionMode === "PER_GRID" ||
                          imgBlock.captionMode === "BOTH";

                        return (
                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
                              <div className="flex items-center gap-2">
                                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                  Grid Columns
                                </label>
                                <select aria-label="Grid Columns"
                                  value={imgBlock.columns}
                                  onChange={(e) =>
                                    updateSection(sec.id, (s) => ({
                                      ...s,
                                      images: {
                                        ...imgBlock,
                                        columns: Number(e.target.value) as
                                          | 1
                                          | 2
                                          | 3
                                          | 4,
                                      },
                                    }))
                                  }
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  <option value={1}>1 Column</option>
                                  <option value={2}>2 Columns</option>
                                  <option value={3}>3 Columns</option>
                                  <option value={4}>4 Columns</option>
                                </select>
                              </div>

                              <div className="flex items-center gap-2">
                                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                  Captions
                                </label>
                                <select aria-label="Captions"
                                  value={imgBlock.captionMode}
                                  onChange={(e) =>
                                    updateSection(sec.id, (s) => ({
                                      ...s,
                                      images: {
                                        ...imgBlock,
                                        captionMode: e.target
                                          .value as ImageCaptionMode,
                                      },
                                    }))
                                  }
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  <option value="PER_IMAGE">Per Image</option>
                                  <option value="PER_GRID">Per Grid</option>
                                  <option value="BOTH">Both</option>
                                </select>
                              </div>

                              <label
                                className={`ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                                  imgBlock.items.length >= MAX_GRID_IMAGES ||
                                  uploadingKey !== null
                                    ? "cursor-not-allowed bg-slate-400"
                                    : "bg-brand hover:bg-brand-hover dark:bg-blue-600"
                                }`}
                              >
                                {uploadingKey === sec.id
                                  ? "Uploading..."
                                  : `+ Upload Image (${imgBlock.items.length}/${MAX_GRID_IMAGES})`}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  className="hidden"
                                  disabled={
                                    imgBlock.items.length >= MAX_GRID_IMAGES ||
                                    uploadingKey !== null
                                  }
                                  onChange={(e) =>
                                    handleSelectImageFile(e, {
                                      sectionId: sec.id,
                                    })
                                  }
                                />
                              </label>
                            </div>
                            {uploadErrors[sec.id] && (
                              <p role="alert" className="text-xs font-medium text-red-600">
                                {uploadErrors[sec.id]}
                              </p>
                            )}

                            {imgBlock.items.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700">
                                No images uploaded yet. Click &ldquo;+ Upload
                                Image&rdquo; to add up to {MAX_GRID_IMAGES}{" "}
                                images.
                              </p>
                            ) : (
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {imgBlock.items.map((img, imgIdx) => (
                                  <div
                                    key={img.id}
                                    className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                                  >
                                    <div className="relative aspect-[16/10] bg-slate-200 dark:bg-slate-800">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={img.url}
                                        alt={
                                          img.caption || `Image ${imgIdx + 1}`
                                        }
                                        className="h-full w-full object-cover"
                                      />
                                      <div className="absolute right-2 top-2 flex items-center gap-1">
                                        <button
                                          aria-label={`Move image ${imgIdx + 1} earlier`}
                                          type="button"
                                          disabled={imgIdx === 0}
                                          onClick={() =>
                                            updateSection(sec.id, (s) => {
                                              const items = [
                                                ...(s.images?.items ?? []),
                                              ];
                                              if (imgIdx === 0) return s;
                                              const t = items[imgIdx];
                                              items[imgIdx] = items[imgIdx - 1];
                                              items[imgIdx - 1] = t;
                                              return {
                                                ...s,
                                                images: { ...imgBlock, items },
                                              };
                                            })
                                          }
                                          className="rounded bg-white/90 px-1.5 py-0.5 text-xs font-bold text-slate-700 disabled:opacity-40"
                                        >
                                          ←
                                        </button>
                                        <button
                                          aria-label={`Move image ${imgIdx + 1} later`}
                                          type="button"
                                          disabled={
                                            imgIdx === imgBlock.items.length - 1
                                          }
                                          onClick={() =>
                                            updateSection(sec.id, (s) => {
                                              const items = [
                                                ...(s.images?.items ?? []),
                                              ];
                                              if (imgIdx >= items.length - 1)
                                                return s;
                                              const t = items[imgIdx];
                                              items[imgIdx] = items[imgIdx + 1];
                                              items[imgIdx + 1] = t;
                                              return {
                                                ...s,
                                                images: { ...imgBlock, items },
                                              };
                                            })
                                          }
                                          className="rounded bg-white/90 px-1.5 py-0.5 text-xs font-bold text-slate-700 disabled:opacity-40"
                                        >
                                          →
                                        </button>
                                        <button
                                          aria-label={`Remove image ${imgIdx + 1}`}
                                          type="button"
                                          onClick={() =>
                                            setPendingConfirm({
                                              title: "Remove Image from Grid",
                                              itemName:
                                                img.caption?.trim() ||
                                                `Image ${imgIdx + 1}`,
                                              confirmLabel: "Remove Image",
                                              onConfirm: () => {
                                                if (
                                                  sessionUploadedUrlsRef.current.has(
                                                    img.url,
                                                  )
                                                ) {
                                                  sessionUploadedUrlsRef.current.delete(
                                                    img.url,
                                                  );
                                                  void deleteUploadedImages([
                                                    img.url,
                                                  ]);
                                                }
                                                updateSection(sec.id, (s) => ({
                                                  ...s,
                                                  images: {
                                                    ...imgBlock,
                                                    items:
                                                      imgBlock.items.filter(
                                                        (it) =>
                                                          it.id !== img.id,
                                                      ),
                                                  },
                                                }));
                                              },
                                            })
                                          }
                                          className="rounded bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white hover:bg-red-700"
                                        >
                                          ✕
                                        </button>
                                      </div>
                                    </div>
                                    {showPerImage && (
                                      <div className="p-2">
                                        <input aria-label={`Caption for image ${imgIdx + 1}`}
                                          type="text"
                                          maxLength={300}
                                          value={img.caption ?? ""}
                                          onChange={(e) =>
                                            updateSection(sec.id, (s) => ({
                                              ...s,
                                              images: {
                                                ...imgBlock,
                                                items: imgBlock.items.map((it) =>
                                                  it.id === img.id
                                                    ? {
                                                        ...it,
                                                        caption: e.target.value,
                                                      }
                                                    : it,
                                                ),
                                              },
                                            }))
                                          }
                                          placeholder={`Caption for image ${imgIdx + 1}`}
                                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                        />
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {showPerGrid && (
                              <div>
                                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                                  Grid Caption
                                </label>
                                <input aria-label="Grid Caption"
                                  type="text"
                                  maxLength={500}
                                  value={imgBlock.gridCaption ?? ""}
                                  onChange={(e) =>
                                    updateSection(sec.id, (s) => ({
                                      ...s,
                                      images: {
                                        ...imgBlock,
                                        gridCaption: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Optional caption shown below the entire image grid..."
                                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Add Component Bar */}
          {!previewMode && (
            <div className="ui-section bg-blue-50/60 p-4 dark:bg-blue-950/20">
              <p className="mb-2.5 text-xs font-bold text-blue-900 dark:text-blue-300">
                Add Component Section ({sections.length}/{MAX_CUSTOM_SECTIONS})
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={sections.length >= MAX_CUSTOM_SECTIONS}
                  onClick={() => addSection("PARAGRAPH")}
                  className="rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-brand shadow-2xs hover:bg-blue-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  + Paragraph / Points
                </button>
                <button
                  type="button"
                  disabled={sections.length >= MAX_CUSTOM_SECTIONS}
                  onClick={() => addSection("TABLE")}
                  className="rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-brand shadow-2xs hover:bg-blue-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  + Table
                </button>
                <button
                  type="button"
                  disabled={sections.length >= MAX_CUSTOM_SECTIONS}
                  onClick={() => addSection("IMAGES")}
                  className="rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-brand shadow-2xs hover:bg-blue-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  + Image / Grid (max {MAX_GRID_IMAGES})
                </button>
                <button
                  type="button"
                  disabled={
                    sections.length >= MAX_CUSTOM_SECTIONS || hasExpenseTable
                  }
                  onClick={() => addSection("EXPENSE_TABLE")}
                  className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 shadow-2xs hover:bg-emerald-50 disabled:opacity-40 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                >
                  {hasExpenseTable
                    ? "Expense Table (Max 1 added)"
                    : "+ Expense Table (Annual, max 1)"}
                </button>
              </div>
            </div>
          )}

          {/* Courses Offered Preview Card */}
          <div className="ui-section p-6">
            <h3 className="font-display text-lg font-semibold text-brand dark:text-slate-100">
              Courses Offered ({courses.length})
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Automatically synced from your Add Courses tab with Year →
              Semester/Trimester cascading subjects.
            </p>
            {courses.length > 0 && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {courses.slice(0, 6).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <span className="truncate font-semibold text-brand dark:text-slate-100">
                      {c.title}
                    </span>
                    <span className="ml-2 shrink-0 font-mono text-xs text-slate-500">
                      {c.durationYears ? `${c.durationYears}y` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirm Discard Changes Modal */}
      {confirmDiscardOpen && (
        <div className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-shell">
            <h3 className="text-sm font-bold text-brand dark:text-slate-100">
              Do you want to discard the changes?
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              Any unsaved edits in the Page Editor will be lost.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  const orphaned = [...sessionUploadedUrlsRef.current];
                  sessionUploadedUrlsRef.current.clear();
                  if (orphaned.length > 0) {
                    void deleteUploadedImages(orphaned);
                  }
                  setConfirmDiscardOpen(false);
                  onClose();
                }}
                className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                Discard &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ImageEditorModal
        file={pendingUpload?.file ?? null}
        preset="BANNER_16_10"
        title={
          pendingUpload?.target === "BANNER"
            ? "Adjust Institute Banner Image"
            : "Adjust Section Image"
        }
        uploading={uploadingKey !== null}
        onCancel={() => setPendingUpload(null)}
        onConfirm={handleConfirmImageEdit}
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
