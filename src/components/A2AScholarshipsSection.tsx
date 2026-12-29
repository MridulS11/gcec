"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import {
  clampNumericString,
  sanitizeDecimalInput,
} from "@/lib/numeric-input";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import {
  COMMON_CURRENCIES,
  formatScholarshipAmount,
  normalizeAmountType,
  type ScholarshipAmountType,
} from "@/lib/scholarship-utils";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { ActionModal, ConfirmDeleteModal } from "./ActionModal";
import {
  DataListActionsMenu,
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListPagination,
  DataListRow,
  DataListSearchInput,
  DataListShell,
  DataListStatusBadge,
} from "./DataList";

export interface ScholarshipRecord {
  id: number;
  title: string;
  description?: string | null;
  sponsor?: string | null;
  amountType?: ScholarshipAmountType | string | null;
  percentage: number;
  flatAmount?: number | null;
  flatCurrency?: string | null;
  eligibleMasterCourseIds: number[];
  eligibleInstituteIds: number[];
  isPublished: boolean;
  createdByEmail: string | null;
  createdAt: string;
}

export interface A2AMasterCourseOption {
  id: number;
  code: string;
  name: string;
  level: string;
}

export interface A2AValidatedInstituteOption {
  id: number;
  instituteCode: string;
  name: string;
  offeredMasterCourseIds?: number[];
}

function getEligibleInstitutes(
  validatedInstitutes: A2AValidatedInstituteOption[],
  selectedCourseIds: number[],
): A2AValidatedInstituteOption[] {
  if (selectedCourseIds.length > 0) {
    return validatedInstitutes.filter((inst) =>
      (inst.offeredMasterCourseIds ?? []).some((mcId) =>
        selectedCourseIds.includes(mcId),
      ),
    );
  }
  return validatedInstitutes.filter(
    (inst) => (inst.offeredMasterCourseIds ?? []).length > 0,
  );
}

function getMatchingCourseCodes(
  inst: A2AValidatedInstituteOption,
  selectedCourseIds: number[],
  masterCourseCodeMap: Map<number, string>,
): string[] {
  const offered = inst.offeredMasterCourseIds ?? [];
  const relevantIds =
    selectedCourseIds.length > 0
      ? offered.filter((id) => selectedCourseIds.includes(id))
      : offered;
  return relevantIds
    .map((id) => masterCourseCodeMap.get(id))
    .filter((code): code is string => Boolean(code));
}

export function A2AScholarshipsSection({
  scholarships,
  masterCourses,
  validatedInstitutes,
  canManage,
  onReload,
  onError,
}: {
  scholarships: ScholarshipRecord[];
  masterCourses: A2AMasterCourseOption[];
  validatedInstitutes: A2AValidatedInstituteOption[];
  canManage: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sponsor, setSponsor] = useState("");
  const [amountType, setAmountType] = useState<ScholarshipAmountType>("PERCENTAGE");
  const [percentage, setPercentage] = useState<number>(50);
  const [flatAmount, setFlatAmount] = useState<string>("5000");
  const [flatCurrency, setFlatCurrency] = useState("USD");
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([]);
  const [selectedInstIds, setSelectedInstIds] = useState<number[]>([]);
  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pagedScholarships, setPagedScholarships] =
    useState<ScholarshipRecord[]>(scholarships);
  const [pagination, setPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, scholarships.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);
  const [confirmDeleteSch, setConfirmDeleteSch] =
    useState<ScholarshipRecord | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSponsor, setEditSponsor] = useState("");
  const [editAmountType, setEditAmountType] =
    useState<ScholarshipAmountType>("PERCENTAGE");
  const [editPercentage, setEditPercentage] = useState<number>(50);
  const [editFlatAmount, setEditFlatAmount] = useState<string>("5000");
  const [editFlatCurrency, setEditFlatCurrency] = useState("USD");
  const [editCourseIds, setEditCourseIds] = useState<number[]>([]);
  const [editInstIds, setEditInstIds] = useState<number[]>([]);
  const [editPublished, setEditPublished] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchScholarships = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (debouncedSearch.trim()) {
        params.set("q", debouncedSearch.trim());
      }
      const res = await fetch(`/api/a2a/scholarships?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedScholarships(data.scholarships || []);
        if (data.pagination) setPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [page, pageSize, debouncedSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchScholarships();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchScholarships]);

  const masterCourseCodeMap = new Map(
    masterCourses.map((mc) => [mc.id, mc.code] as const),
  );
  const eligibleInstitutesForCreate = getEligibleInstitutes(
    validatedInstitutes,
    selectedCourseIds,
  );
  const eligibleInstitutesForEdit = getEligibleInstitutes(
    validatedInstitutes,
    editCourseIds,
  );

  function toggleId(
    list: number[],
    setter: (next: number[]) => void,
    id: number,
  ) {
    if (list.includes(id)) setter(list.filter((item) => item !== id));
    else setter([...list, id]);
  }

  function handleToggleCreateCourse(courseId: number) {
    const nextCourseIds = selectedCourseIds.includes(courseId)
      ? selectedCourseIds.filter((id) => id !== courseId)
      : [...selectedCourseIds, courseId];
    setSelectedCourseIds(nextCourseIds);
    const allowedIds = new Set(
      getEligibleInstitutes(validatedInstitutes, nextCourseIds).map(
        (inst) => inst.id,
      ),
    );
    setSelectedInstIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }

  function handleClearCreateCourses() {
    setSelectedCourseIds([]);
    const allowedIds = new Set(
      getEligibleInstitutes(validatedInstitutes, []).map((inst) => inst.id),
    );
    setSelectedInstIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }

  function handleToggleEditCourse(courseId: number) {
    const nextCourseIds = editCourseIds.includes(courseId)
      ? editCourseIds.filter((id) => id !== courseId)
      : [...editCourseIds, courseId];
    setEditCourseIds(nextCourseIds);
    const allowedIds = new Set(
      getEligibleInstitutes(validatedInstitutes, nextCourseIds).map(
        (inst) => inst.id,
      ),
    );
    setEditInstIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/a2a/scholarships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: description.trim() || null,
          sponsor: sponsor.trim() || null,
          amountType,
          percentage: amountType === "PERCENTAGE" ? Number(percentage) : 0,
          flatAmount: amountType === "FLAT" ? Number(flatAmount) : null,
          flatCurrency,
          eligibleMasterCourseIds: selectedCourseIds,
          eligibleInstituteIds: selectedInstIds,
          isPublished,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to create scholarship.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const createdAmountLabel = data.scholarship
        ? formatScholarshipAmount(data.scholarship)
        : amountType === "FLAT"
          ? `${flatCurrency} ${flatAmount} Flat`
          : `${percentage}%`;
      setTitle("");
      setDescription("");
      setSponsor("");
      setAmountType("PERCENTAGE");
      setPercentage(50);
      setFlatAmount("5000");
      setFlatCurrency("USD");
      setSelectedCourseIds([]);
      setSelectedInstIds([]);
      setIsPublished(true);
      setShowCreateModal(false);
      const savedMsg = `Scholarship "${data.scholarship?.title || title}" (${createdAmountLabel}) saved.`;
      setSuccessMsg(savedMsg);
      showSnackbar(savedMsg);
      await Promise.all([fetchScholarships(), onReload()]);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(sch: ScholarshipRecord) {
    onError(null);
    setSuccessMsg(null);
    setEditingId(sch.id);
    setEditTitle(sch.title);
    setEditDescription(sch.description ?? "");
    setEditSponsor(sch.sponsor ?? "");
    const normalizedType = normalizeAmountType(sch.amountType);
    setEditAmountType(normalizedType);
    setEditPercentage(sch.percentage || 50);
    setEditFlatAmount(
      sch.flatAmount != null && Number.isFinite(Number(sch.flatAmount))
        ? String(sch.flatAmount)
        : "",
    );
    setEditFlatCurrency((sch.flatCurrency || "USD").toUpperCase());
    const initialCourseIds = Array.isArray(sch.eligibleMasterCourseIds)
      ? sch.eligibleMasterCourseIds
      : [];
    const initialInstIds = Array.isArray(sch.eligibleInstituteIds)
      ? sch.eligibleInstituteIds
      : [];
    const allowedIds = new Set(
      getEligibleInstitutes(validatedInstitutes, initialCourseIds).map(
        (inst) => inst.id,
      ),
    );
    setEditCourseIds(initialCourseIds);
    setEditInstIds(initialInstIds.filter((id) => allowedIds.has(id)));
    setEditPublished(sch.isPublished);
  }

  async function handleSaveEdit(e: React.FormEvent, scholarshipId: number) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    setBusyId(scholarshipId);
    try {
      const res = await fetch("/api/a2a/scholarships", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scholarshipId,
          title: editTitle,
          description: editDescription.trim() || null,
          sponsor: editSponsor.trim() || null,
          amountType: editAmountType,
          percentage:
            editAmountType === "PERCENTAGE" ? Number(editPercentage) : 0,
          flatAmount:
            editAmountType === "FLAT" ? Number(editFlatAmount) : null,
          flatCurrency: editFlatCurrency,
          eligibleMasterCourseIds: editCourseIds,
          eligibleInstituteIds: editInstIds,
          isPublished: editPublished,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update scholarship.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingId(null);
      setSuccessMsg("Scholarship updated.");
      showSnackbar("Scholarship updated.");
      await Promise.all([fetchScholarships(), onReload()]);
    } finally {
      setBusyId(null);
    }
  }

  async function handleTogglePublish(sch: ScholarshipRecord) {
    onError(null);
    setSuccessMsg(null);
    setBusyId(sch.id);
    try {
      const res = await fetch("/api/a2a/scholarships", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scholarshipId: sch.id,
          isPublished: !sch.isPublished,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to toggle scholarship status.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const toggleMsg = `"${sch.title}" is now ${!sch.isPublished ? "Published" : "Draft"}.`;
      setSuccessMsg(toggleMsg);
      showSnackbar(toggleMsg);
      await Promise.all([fetchScholarships(), onReload()]);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(sch: ScholarshipRecord) {
    onError(null);
    setSuccessMsg(null);
    setBusyId(sch.id);
    try {
      const res = await fetch(
        `/api/a2a/scholarships?scholarshipId=${sch.id}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete scholarship.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      if (editingId === sch.id) setEditingId(null);
      setConfirmDeleteSch(null);
      const deleteMsg = `Deleted scholarship "${sch.title}".`;
      setSuccessMsg(deleteMsg);
      showSnackbar(deleteMsg);
      await Promise.all([fetchScholarships(), onReload()]);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Scholarships Directory */}
      <DataListShell>
        <div className="ui-head mb-5 flex flex-wrap items-center gap-3">
          <div>
            <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Scholarships ({pagination.total})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Manage published and draft scholarship schemes available across the
              A2A Portal.
            </p>
          </div>

          <div className="ui-actions">
            <DataListSearchInput
              value={searchQuery}
              onChange={(next) => {
                setSearchQuery(next);
                setPage(1);
              }}
              placeholder="Search scholarships, courses, institutes..."
            />
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  onError(null);
                  setShowCreateModal(true);
                }}
                className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                + Add Scholarship
              </button>
            )}
          </div>
        </div>

        {successMsg && (
          <p className="mb-4 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            {successMsg}
          </p>
        )}

        <DataListContainer minWidthClass="min-w-[780px]">
          <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_120px_minmax(200px,1.8fr)_130px_220px]">
            <DataListHeaderCell label="Scholarship" sortable />
            <DataListHeaderCell label="Coverage" sortable />
            <DataListHeaderCell label="Eligible Scope" />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {pagedScholarships.length === 0 ? (
            <DataListEmpty
              message={
                !debouncedSearch.trim()
                  ? "No scholarships created yet. Click '+ Add Scholarship' to create one."
                  : "No scholarships match your search."
              }
            />
          ) : (
            <DataListBody>
              {pagedScholarships.map((sch) => {
                const courseLabels =
                  sch.eligibleMasterCourseIds?.length > 0
                    ? sch.eligibleMasterCourseIds
                        .map(
                          (id) =>
                            masterCourses.find((m) => m.id === id)?.code ??
                            null,
                        )
                        .filter(Boolean)
                    : [];
                const instLabels =
                  sch.eligibleInstituteIds?.length > 0
                    ? sch.eligibleInstituteIds
                        .map(
                          (id) =>
                            validatedInstitutes.find((i) => i.id === id)
                              ?.instituteCode ?? null,
                        )
                        .filter(Boolean)
                    : [];

                return (
                  <DataListRow
                    key={sch.id}
                    columnsClass="grid-cols-[minmax(190px,2fr)_150px_minmax(200px,1.8fr)_130px_220px]"
                  >
                    <DataListCell
                      primary={sch.title}
                      secondary={
                        [
                          sch.sponsor ? `Sponsor: ${sch.sponsor}` : null,
                          sch.description
                            ? sch.description.slice(0, 72) +
                              (sch.description.length > 72 ? "…" : "")
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") ||
                        (sch.createdByEmail
                          ? `Created by ${sch.createdByEmail}`
                          : "A2A Scholarship Scheme")
                      }
                    />
                    <DataListCell
                      primary={formatScholarshipAmount(sch, { compact: true })}
                      secondary={
                        normalizeAmountType(sch.amountType) === "FLAT"
                          ? "Flat amount (annual)"
                          : "Per sem / tri waiver"
                      }
                    />
                    <DataListCell
                      primary={
                        courseLabels.length > 0
                          ? `Courses: ${courseLabels.join(", ")}`
                          : "All Catalog Courses"
                      }
                      secondary={
                        instLabels.length > 0
                          ? `Institutes: ${instLabels.join(", ")}`
                          : "All Validated Institutes"
                      }
                    />
                    <div>
                      <DataListStatusBadge
                        tone={sch.isPublished ? "success" : "warning"}
                        label={sch.isPublished ? "Published" : "Draft"}
                      />
                    </div>
                    <DataListActionsMenu
                      items={
                        canManage
                          ? [
                              {
                                label: sch.isPublished ? "Unpublish" : "Publish",
                                tone: sch.isPublished ? "warning" : "success",
                                disabled: busyId === sch.id,
                                onClick: () => handleTogglePublish(sch),
                              },
                              {
                                label: "Configure",
                                onClick: () => startEdit(sch),
                              },
                              {
                                label: "Delete",
                                tone: "danger",
                                disabled: busyId === sch.id,
                                onClick: () => setConfirmDeleteSch(sch),
                              },
                            ]
                          : []
                      }
                    />
                  </DataListRow>
                );
              })}
            </DataListBody>
          )}
        </DataListContainer>

        <DataListPagination
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          loading={fetchingPage}
        />
      </DataListShell>

      {/* Add Scholarship Modal */}
      <ActionModal
        open={showCreateModal && canManage}
        title="Publish Scholarship Scheme"
        subtitle="Configure coverage percentage, eligible courses from the standardized catalog, and participating validated institutes."
        maxWidthClass="max-w-3xl"
        onClose={() => setShowCreateModal(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="field-aascholarshipssection-605" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Scholarship Title
              </label>
              <input id="field-aascholarshipssection-605"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Global STEM Merit Scholarship 2026"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="field-aascholarshipssection-618" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Sponsor (Optional)
              </label>
              <input id="field-aascholarshipssection-618"
                type="text"
                maxLength={160}
                value={sponsor}
                onChange={(e) => setSponsor(e.target.value)}
                placeholder="e.g. GCEC Foundation / Partner Trust"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="field-aascholarshipssection-634" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Amount Type
              </label>
              <select id="field-aascholarshipssection-634"
                value={amountType}
                onChange={(e) =>
                  setAmountType(e.target.value as ScholarshipAmountType)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="PERCENTAGE">Percentage (per sem/tri)</option>
                <option value="FLAT">Flat Amount</option>
              </select>
            </div>
            {amountType === "PERCENTAGE" ? (
              <div className="sm:col-span-2">
                <label htmlFor="field-aascholarshipssection-650" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Scholarship Percentage (% per sem/tri)
                </label>
                <input id="field-aascholarshipssection-650"
                  type="text"
                  inputMode="decimal"
                  required
                  value={percentage === 0 ? "" : String(percentage)}
                  onChange={(e) => {
                    const { value } = clampNumericString(e.target.value, 100);
                    setPercentage(value === "" ? 0 : Number(value));
                  }}
                  placeholder="e.g. 50"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="field-aascholarshipssection-669" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                    Flat Amount
                  </label>
                  <input id="field-aascholarshipssection-669"
                    type="text"
                    inputMode="decimal"
                    required
                    value={flatAmount}
                    onChange={(e) =>
                      setFlatAmount(sanitizeDecimalInput(e.target.value))
                    }
                    placeholder="e.g. 5000"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="field-aascholarshipssection-685" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                    Currency
                  </label>
                  <select id="field-aascholarshipssection-685"
                    value={flatCurrency}
                    onChange={(e) => setFlatCurrency(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    {COMMON_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          <div>
            <label htmlFor="field-aascholarshipssection-705" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Description (Optional)
            </label>
            <textarea id="field-aascholarshipssection-705"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe eligibility criteria, renewal terms, and what this scholarship covers..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Courses Offered For ({selectedCourseIds.length} selected)
                </p>
                {selectedCourseIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCreateCourses}
                    className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    All Courses
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Leave unchecked for all courses, or select specific catalog
                courses.
              </p>
              <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                {masterCourses.map((mc) => (
                  <label
                    key={mc.id}
                    className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200"
                  >
                    <input
                      type="checkbox"
                      checked={selectedCourseIds.includes(mc.id)}
                      onChange={() => handleToggleCreateCourse(mc.id)}
                      className="accent-brand"
                    />
                    <span className="truncate">
                      {mc.name}{" "}
                      <span className="font-mono text-xs text-slate-400">
                        ({mc.code})
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Institutes Eligible ({selectedInstIds.length} selected ·{" "}
                  {eligibleInstitutesForCreate.length} eligible)
                </p>
                {selectedInstIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedInstIds([])}
                    className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    All Eligible
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {selectedCourseIds.length > 0
                  ? "Showing only validated institutes offering the selected course(s)."
                  : "Showing validated institutes with at least one active catalog course."}
              </p>
              <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                {eligibleInstitutesForCreate.length === 0 ? (
                  <p className="text-slate-400">
                    {selectedCourseIds.length > 0
                      ? "No validated institutes currently offer the selected course(s)."
                      : "No validated institutes have added catalog courses yet."}
                  </p>
                ) : (
                  eligibleInstitutesForCreate.map((inst) => {
                    const matchingCodes = getMatchingCourseCodes(
                      inst,
                      selectedCourseIds,
                      masterCourseCodeMap,
                    );
                    return (
                      <label
                        key={inst.id}
                        className="flex cursor-pointer items-center justify-between gap-2 text-slate-700 dark:text-slate-200"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedInstIds.includes(inst.id)}
                            onChange={() =>
                              toggleId(
                                selectedInstIds,
                                setSelectedInstIds,
                                inst.id,
                              )
                            }
                            className="accent-brand"
                          />
                          <span className="truncate">
                            {inst.name}{" "}
                            <span className="font-mono text-xs text-slate-400">
                              ({inst.instituteCode})
                            </span>
                          </span>
                        </span>
                        {matchingCodes.length > 0 && (
                          <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            {matchingCodes.join(", ")}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="accent-brand"
              />
              <span>Publish immediately (visible for student referrals)</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {saving
                  ? "Saving..."
                  : isPublished
                    ? "Publish Scholarship"
                    : "Save as Draft"}
              </button>
            </div>
          </div>
        </form>
      </ActionModal>

      {/* Edit Scholarship Modal */}
      <ActionModal
        open={editingId !== null && canManage}
        title="Configure Scholarship"
        subtitle="Update scholarship percentage, eligible courses, or participating institutes."
        maxWidthClass="max-w-3xl"
        onClose={() => setEditingId(null)}
      >
        {editingId !== null && (
          <form
            onSubmit={(e) => handleSaveEdit(e, editingId)}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="field-aascholarshipssection-884" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Title
                </label>
                <input id="field-aascholarshipssection-884"
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label htmlFor="field-aascholarshipssection-896" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Sponsor (Optional)
                </label>
                <input id="field-aascholarshipssection-896"
                  type="text"
                  maxLength={160}
                  value={editSponsor}
                  onChange={(e) => setEditSponsor(e.target.value)}
                  placeholder="e.g. GCEC Foundation"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="field-aascholarshipssection-912" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Amount Type
                </label>
                <select id="field-aascholarshipssection-912"
                  value={editAmountType}
                  onChange={(e) =>
                    setEditAmountType(e.target.value as ScholarshipAmountType)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="PERCENTAGE">Percentage (per sem/tri)</option>
                  <option value="FLAT">Flat Amount</option>
                </select>
              </div>
              {editAmountType === "PERCENTAGE" ? (
                <div className="sm:col-span-2">
                  <label htmlFor="field-aascholarshipssection-928" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                    Percentage (% per sem/tri)
                  </label>
                  <input id="field-aascholarshipssection-928"
                    type="text"
                    inputMode="decimal"
                    required
                    value={editPercentage === 0 ? "" : String(editPercentage)}
                    onChange={(e) => {
                      const { value } = clampNumericString(e.target.value, 100);
                      setEditPercentage(value === "" ? 0 : Number(value));
                    }}
                    placeholder="e.g. 50"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="field-aascholarshipssection-947" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                      Flat Amount
                    </label>
                    <input id="field-aascholarshipssection-947"
                      type="text"
                      inputMode="decimal"
                      required
                      value={editFlatAmount}
                      onChange={(e) =>
                        setEditFlatAmount(sanitizeDecimalInput(e.target.value))
                      }
                      placeholder="e.g. 5000"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="field-aascholarshipssection-963" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                      Currency
                    </label>
                    <select id="field-aascholarshipssection-963"
                      value={editFlatCurrency}
                      onChange={(e) => setEditFlatCurrency(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {COMMON_CURRENCIES.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            <div>
              <label htmlFor="field-aascholarshipssection-983" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Description (Optional)
              </label>
              <textarea id="field-aascholarshipssection-983"
                rows={3}
                maxLength={2000}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="Describe eligibility criteria, renewal terms, and what this scholarship covers..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                <p className="mb-1.5 text-xs font-bold text-slate-500">
                  Eligible Courses ({editCourseIds.length} selected)
                </p>
                {masterCourses.map((mc) => (
                  <label
                    key={mc.id}
                    className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <input
                      type="checkbox"
                      checked={editCourseIds.includes(mc.id)}
                      onChange={() => handleToggleEditCourse(mc.id)}
                      className="accent-brand"
                    />
                    <span>
                      {mc.name} ({mc.code})
                    </span>
                  </label>
                ))}
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                <p className="mb-1.5 text-xs font-bold text-slate-500">
                  Eligible Institutes ({editInstIds.length} selected ·{" "}
                  {eligibleInstitutesForEdit.length} eligible)
                </p>
                {eligibleInstitutesForEdit.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {editCourseIds.length > 0
                      ? "No validated institutes currently offer the selected course(s)."
                      : "No validated institutes have added catalog courses yet."}
                  </p>
                ) : (
                  eligibleInstitutesForEdit.map((inst) => {
                    const matchingCodes = getMatchingCourseCodes(
                      inst,
                      editCourseIds,
                      masterCourseCodeMap,
                    );
                    return (
                      <label
                        key={inst.id}
                        className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={editInstIds.includes(inst.id)}
                            onChange={() =>
                              toggleId(editInstIds, setEditInstIds, inst.id)
                            }
                            className="accent-brand"
                          />
                          <span className="truncate">
                            {inst.name} ({inst.instituteCode})
                          </span>
                        </span>
                        {matchingCodes.length > 0 && (
                          <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            {matchingCodes.join(", ")}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={editPublished}
                  onChange={(e) => setEditPublished(e.target.checked)}
                  className="accent-brand"
                />
                <span>Published</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingId}
                  className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  {busyId === editingId ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          </form>
        )}
      </ActionModal>

      <ConfirmDeleteModal
        open={confirmDeleteSch !== null}
        title="Delete Scholarship Scheme"
        itemName={confirmDeleteSch?.title || ""}
        warningMessage="Deleting this scholarship removes it permanently from future student discovery and referral assignments."
        busy={confirmDeleteSch !== null && busyId === confirmDeleteSch.id}
        onCancel={() => setConfirmDeleteSch(null)}
        onConfirm={() => {
          if (confirmDeleteSch) void handleDelete(confirmDeleteSch);
        }}
      />
    </div>
  );
}
