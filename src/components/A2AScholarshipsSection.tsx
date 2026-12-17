"use client";

import { useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import {
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListRow,
  DataListShell,
  DataListStatusBadge,
} from "./DataList";

export interface ScholarshipRecord {
  id: number;
  title: string;
  percentage: number;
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
  const [percentage, setPercentage] = useState<number>(50);
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([]);
  const [selectedInstIds, setSelectedInstIds] = useState<number[]>([]);
  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPercentage, setEditPercentage] = useState<number>(50);
  const [editCourseIds, setEditCourseIds] = useState<number[]>([]);
  const [editInstIds, setEditInstIds] = useState<number[]>([]);
  const [editPublished, setEditPublished] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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
          percentage: Number(percentage),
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
      setTitle("");
      setPercentage(50);
      setSelectedCourseIds([]);
      setSelectedInstIds([]);
      setIsPublished(true);
      const savedMsg = `Scholarship "${data.scholarship?.title || title}" (${percentage}%) saved.`;
      setSuccessMsg(savedMsg);
      showSnackbar(savedMsg);
      await onReload();
    } finally {
      setSaving(false);
    }
  }

  function startEdit(sch: ScholarshipRecord) {
    onError(null);
    setSuccessMsg(null);
    setEditingId(sch.id);
    setEditTitle(sch.title);
    setEditPercentage(sch.percentage);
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
          percentage: Number(editPercentage),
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
      await onReload();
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
      await onReload();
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
      const deleteMsg = `Deleted scholarship "${sch.title}".`;
      setSuccessMsg(deleteMsg);
      showSnackbar(deleteMsg);
      await onReload();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h3 className="text-base font-bold text-[#0B1F3A]">
            Publish Scholarship Scheme
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Configure scholarship percentage, eligible courses from the
            standardized catalog, and participating validated institutes.
          </p>

          {successMsg && (
            <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              {successMsg}
            </p>
          )}

          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Scholarship Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Global STEM Merit Scholarship 2026"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Scholarship Percentage (%)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={100}
                  value={percentage}
                  onChange={(e) => setPercentage(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Courses Offered For ({selectedCourseIds.length} selected)
                  </p>
                  {selectedCourseIds.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCreateCourses}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      All Courses
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Leave unchecked for all courses, or select specific catalog
                  courses.
                </p>
                <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                  {masterCourses.map((mc) => (
                    <label
                      key={mc.id}
                      className="flex cursor-pointer items-center gap-2 text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={selectedCourseIds.includes(mc.id)}
                        onChange={() => handleToggleCreateCourse(mc.id)}
                        className="accent-[#0B1F3A]"
                      />
                      <span className="truncate">
                        {mc.name}{" "}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({mc.code})
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Institutes Eligible ({selectedInstIds.length} selected ·{" "}
                    {eligibleInstitutesForCreate.length} eligible)
                  </p>
                  {selectedInstIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedInstIds([])}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      All Eligible
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {selectedCourseIds.length > 0
                    ? "Showing only validated institutes that offer the selected course(s). Leave unchecked for all eligible."
                    : "Showing validated institutes with at least one active catalog course. Leave unchecked for all eligible."}
                </p>
                <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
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
                          className="flex cursor-pointer items-center justify-between gap-2 text-slate-700"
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
                              className="accent-[#0B1F3A]"
                            />
                            <span className="truncate">
                              {inst.name}{" "}
                              <span className="font-mono text-[10px] text-slate-400">
                                ({inst.instituteCode})
                              </span>
                            </span>
                          </span>
                          {matchingCodes.length > 0 && (
                            <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-700">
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

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="accent-[#0B1F3A]"
                />
                <span>Publish immediately (visible for student referrals)</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
              >
                {saving
                  ? "Saving..."
                  : isPublished
                    ? "Publish Scholarship"
                    : "Save as Draft"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Scholarships Directory */}
      <DataListShell>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Scholarships ({scholarships.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Manage published and draft scholarship schemes available across the
              A2A Portal.
            </p>
          </div>
          {!canManage && successMsg && (
            <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              {successMsg}
            </p>
          )}
        </div>

        <DataListContainer minWidthClass="min-w-[780px]">
          <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_120px_minmax(200px,1.8fr)_130px_210px]">
            <DataListHeaderCell label="Scholarship" sortable />
            <DataListHeaderCell label="Coverage" sortable />
            <DataListHeaderCell label="Eligible Scope" />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {scholarships.length === 0 ? (
            <DataListEmpty message="No scholarships created yet." />
          ) : (
            <DataListBody>
              {scholarships.map((sch) => {
                const isEditing = editingId === sch.id;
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
                    columnsClass="grid-cols-[minmax(190px,2fr)_120px_minmax(200px,1.8fr)_130px_210px]"
                    expandedContent={
                      isEditing ? (
                        <form
                          onSubmit={(e) => handleSaveEdit(e, sch.id)}
                          className="space-y-3"
                        >
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="sm:col-span-2">
                              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                Title
                              </label>
                              <input
                                type="text"
                                required
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                Percentage (%)
                              </label>
                              <input
                                type="number"
                                required
                                min={1}
                                max={100}
                                value={editPercentage}
                                onChange={(e) =>
                                  setEditPercentage(Number(e.target.value))
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                          </div>

                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Eligible Courses ({editCourseIds.length}{" "}
                                selected)
                              </p>
                              {masterCourses.map((mc) => (
                                <label
                                  key={mc.id}
                                  className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200"
                                >
                                  <input
                                    type="checkbox"
                                    checked={editCourseIds.includes(mc.id)}
                                    onChange={() =>
                                      handleToggleEditCourse(mc.id)
                                    }
                                    className="accent-[#0B1F3A]"
                                  />
                                  <span>
                                    {mc.name} ({mc.code})
                                  </span>
                                </label>
                              ))}
                            </div>
                            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Eligible Institutes ({editInstIds.length}{" "}
                                selected · {eligibleInstitutesForEdit.length}{" "}
                                eligible)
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
                                          checked={editInstIds.includes(
                                            inst.id,
                                          )}
                                          onChange={() =>
                                            toggleId(
                                              editInstIds,
                                              setEditInstIds,
                                              inst.id,
                                            )
                                          }
                                          className="accent-[#0B1F3A]"
                                        />
                                        <span className="truncate">
                                          {inst.name} ({inst.instituteCode})
                                        </span>
                                      </span>
                                      {matchingCodes.length > 0 && (
                                        <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                                          {matchingCodes.join(", ")}
                                        </span>
                                      )}
                                    </label>
                                  );
                                })
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200">
                              <input
                                type="checkbox"
                                checked={editPublished}
                                onChange={(e) =>
                                  setEditPublished(e.target.checked)
                                }
                                className="accent-[#0B1F3A]"
                              />
                              <span>Published</span>
                            </label>
                            <button
                              type="submit"
                              disabled={busyId === sch.id}
                              className="rounded-xl bg-[#0B1F3A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                            >
                              {busyId === sch.id ? "Saving..." : "Save Changes"}
                            </button>
                          </div>
                        </form>
                      ) : undefined
                    }
                  >
                    <DataListCell
                      primary={sch.title}
                      secondary={
                        sch.createdByEmail
                          ? `Created by ${sch.createdByEmail}`
                          : "A2A Scholarship Scheme"
                      }
                    />
                    <DataListCell
                      primary={`${sch.percentage}%`}
                      secondary="Tuition waiver"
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
                    <div className="flex items-center justify-end gap-1.5">
                      {canManage ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === sch.id}
                            onClick={() => handleTogglePublish(sch)}
                            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            {sch.isPublished ? "Unpublish" : "Publish"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              isEditing ? setEditingId(null) : startEdit(sch)
                            }
                            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            {isEditing ? "Cancel" : "Edit"}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === sch.id}
                            onClick={() => handleDelete(sch)}
                            className="rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                          >
                            Delete
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">View only</span>
                      )}
                    </div>
                  </DataListRow>
                );
              })}
            </DataListBody>
          )}
        </DataListContainer>
      </DataListShell>
    </div>
  );
}
