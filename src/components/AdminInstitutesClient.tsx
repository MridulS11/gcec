"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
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
import {
  PortalDocumentModal,
  type PortalDocumentItem,
} from "./PortalDocumentModal";

interface DocItem {
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
}

interface InstituteItem {
  id: number;
  instituteCode: string;
  shortTag: string;
  name: string;
  ownerEmail: string | null;
  officialName: string | null;
  registrarPhone: string | null;
  website: string | null;
  address: string | null;
  validationStatus: string;
  reviewRequired?: boolean;
  reviewComment?: string | null;
  isActive?: boolean;
  documents: DocItem[];
}

interface MasterCourseRecord {
  id: number;
  code: string;
  name: string;
  level: string;
}

type InstituteSubTab = "PENDING" | "VALIDATED" | "CATALOG";

export function AdminInstitutesClient({
  canManage = true,
  onActivity,
  subTab: controlledSubTab,
  onSubTabChange,
}: {
  canManage?: boolean;
  onActivity?: () => Promise<void>;
  subTab?: InstituteSubTab;
  onSubTabChange?: (tab: InstituteSubTab) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [localSubTab, setLocalSubTab] = useState<InstituteSubTab>("PENDING");
  const subTab = controlledSubTab ?? localSubTab;
  const setSubTab = (tab: InstituteSubTab) => {
    setLocalSubTab(tab);
    onSubTabChange?.(tab);
  };
  const [pending, setPending] = useState<InstituteItem[]>([]);
  const [validated, setValidated] = useState<InstituteItem[]>([]);
  const [masterCourses, setMasterCourses] = useState<MasterCourseRecord[]>([]);
  const [validatingId, setValidatingId] = useState<number | null>(null);
  const [busyInstId, setBusyInstId] = useState<number | null>(null);
  const [reviewingInst, setReviewingInst] = useState<InstituteItem | null>(null);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Search & pagination state
  const [pendingSearch, setPendingSearch] = useState("");
  const debouncedPendingSearch = useDebouncedValue(pendingSearch, 250);
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingPageSize, setPendingPageSize] = useState(10);
  const [pendingPagination, setPendingPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, 0),
  );

  const [validatedSearch, setValidatedSearch] = useState("");
  const debouncedValidatedSearch = useDebouncedValue(validatedSearch, 250);
  const [validatedPage, setValidatedPage] = useState(1);
  const [validatedPageSize, setValidatedPageSize] = useState(10);
  const [validatedPagination, setValidatedPagination] =
    useState<PaginationMeta>(() => buildPaginationMeta(1, 10, 0));

  const [courseSearch, setCourseSearch] = useState("");
  const debouncedCourseSearch = useDebouncedValue(courseSearch, 250);
  const [coursePage, setCoursePage] = useState(1);
  const [coursePageSize, setCoursePageSize] = useState(10);
  const [coursePagination, setCoursePagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, 0),
  );

  const [pendingTotalBadge, setPendingTotalBadge] = useState(0);
  const [validatedTotalBadge, setValidatedTotalBadge] = useState(0);
  const [catalogTotalBadge, setCatalogTotalBadge] = useState(0);
  const [fetchingPage, setFetchingPage] = useState(false);

  // Institute Configure / Delete Modals
  const [editingInst, setEditingInst] = useState<InstituteItem | null>(null);
  const [editInstName, setEditInstName] = useState("");
  const [editInstOfficial, setEditInstOfficial] = useState("");
  const [editInstPhone, setEditInstPhone] = useState("");
  const [editInstWebsite, setEditInstWebsite] = useState("");
  const [editInstAddress, setEditInstAddress] = useState("");
  const [savingInst, setSavingInst] = useState(false);
  const [confirmDeleteInst, setConfirmDeleteInst] =
    useState<InstituteItem | null>(null);
  const [deletingInst, setDeletingInst] = useState(false);

  // Master Course Add / Edit / Delete Modals
  const [showAddMasterModal, setShowAddMasterModal] = useState(false);
  const [mcCode, setMcCode] = useState("");
  const [mcName, setMcName] = useState("");
  const [mcLevel, setMcLevel] = useState("UNDERGRADUATE");
  const [addingMaster, setAddingMaster] = useState(false);

  const [editingCourse, setEditingCourse] =
    useState<MasterCourseRecord | null>(null);
  const [editMcCode, setEditMcCode] = useState("");
  const [editMcName, setEditMcName] = useState("");
  const [editMcLevel, setEditMcLevel] = useState("UNDERGRADUATE");
  const [savingCourse, setSavingCourse] = useState(false);
  const [confirmDeleteCourse, setConfirmDeleteCourse] =
    useState<MasterCourseRecord | null>(null);
  const [deletingCourse, setDeletingCourse] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<PortalDocumentItem | null>(null);

  const fetchPending = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        status: "PENDING",
        page: String(pendingPage),
        pageSize: String(pendingPageSize),
      });
      if (debouncedPendingSearch.trim()) {
        params.set("q", debouncedPendingSearch.trim());
      }
      const res = await fetch(`/api/a2a/institutes?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPending(data.institutes || []);
        if (data.pagination) setPendingPagination(data.pagination);
        if (data.counts) {
          setPendingTotalBadge(data.counts.pending ?? 0);
          setValidatedTotalBadge(data.counts.validated ?? 0);
        }
      }
    } finally {
      setFetchingPage(false);
      setLoading(false);
    }
  }, [pendingPage, pendingPageSize, debouncedPendingSearch]);

  const fetchValidated = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        status: "VALIDATED",
        page: String(validatedPage),
        pageSize: String(validatedPageSize),
      });
      if (debouncedValidatedSearch.trim()) {
        params.set("q", debouncedValidatedSearch.trim());
      }
      const res = await fetch(`/api/a2a/institutes?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setValidated(data.institutes || []);
        if (data.pagination) setValidatedPagination(data.pagination);
        if (data.counts) {
          setPendingTotalBadge(data.counts.pending ?? 0);
          setValidatedTotalBadge(data.counts.validated ?? 0);
        }
      }
    } finally {
      setFetchingPage(false);
      setLoading(false);
    }
  }, [validatedPage, validatedPageSize, debouncedValidatedSearch]);

  const fetchCatalog = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(coursePage),
        pageSize: String(coursePageSize),
      });
      if (debouncedCourseSearch.trim()) {
        params.set("q", debouncedCourseSearch.trim());
      }
      const res = await fetch(`/api/master-courses?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setMasterCourses(data.masterCourses || []);
        if (data.pagination) {
          setCoursePagination(data.pagination);
          if (!debouncedCourseSearch.trim()) {
            setCatalogTotalBadge(data.pagination.total ?? 0);
          }
        }
      }
    } finally {
      setFetchingPage(false);
      setLoading(false);
    }
  }, [coursePage, coursePageSize, debouncedCourseSearch]);

  const loadInstitutes = useCallback(async () => {
    await Promise.all([fetchPending(), fetchValidated(), fetchCatalog()]);
  }, [fetchPending, fetchValidated, fetchCatalog]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchPending();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchPending]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchValidated();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchValidated]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchCatalog();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchCatalog]);

  async function handleValidate(instituteId: number) {
    setError(null);
    setSuccessMsg(null);
    setValidatingId(instituteId);
    try {
      const res = await fetch("/api/a2a/institutes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instituteId, action: "VALIDATE" }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to validate institute.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setSuccessMsg("Institute validated and listed.");
      showSnackbar("Institute validated and approved.");
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setValidatingId(null);
    }
  }

  async function handleAddMasterCourse(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setAddingMaster(true);
    try {
      const res = await fetch("/api/master-courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: mcCode,
          name: mcName,
          level: mcLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to add standardized course.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setMcCode("");
      setMcName("");
      setShowAddMasterModal(false);
      const addedLabel = `Added "${data.masterCourse?.name || mcName}" to standardized catalog.`;
      setSuccessMsg(addedLabel);
      showSnackbar(addedLabel);
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setAddingMaster(false);
    }
  }

  async function handleMarkInstituteReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewingInst) return;
    const trimmed = reviewComment.trim();
    if (trimmed.length < 3) {
      setReviewError("Please provide a brief review comment (at least 3 characters).");
      return;
    }
    setReviewError(null);
    setSubmittingReview(true);
    try {
      const res = await fetch("/api/a2a/institutes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instituteId: reviewingInst.id,
          action: "MARK_REVIEW",
          comment: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to mark institute for review.";
        setReviewError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setReviewingInst(null);
      setReviewComment("");
      const msg = "Institute marked for review. They will be prompted to re-submit.";
      setSuccessMsg(msg);
      showSnackbar(msg, "info");
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleTogglePauseInstitute(inst: InstituteItem) {
    setError(null);
    setSuccessMsg(null);
    setBusyInstId(inst.id);
    const nextActive = inst.isActive === false;
    try {
      const res = await fetch("/api/a2a/institutes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instituteId: inst.id,
          action: "TOGGLE_PAUSE",
          isActive: nextActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update institute status.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = nextActive
        ? `Resumed "${inst.name}".`
        : `Paused "${inst.name}".`;
      setSuccessMsg(msg);
      showSnackbar(msg, nextActive ? "success" : "info");
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setBusyInstId(null);
    }
  }

  function startEditInstitute(inst: InstituteItem) {
    setError(null);
    setEditingInst(inst);
    setEditInstName(inst.name);
    setEditInstOfficial(inst.officialName || "");
    setEditInstPhone(inst.registrarPhone || "");
    setEditInstWebsite(inst.website || "");
    setEditInstAddress(inst.address || "");
  }

  async function handleSaveInstitute(e: React.FormEvent) {
    e.preventDefault();
    if (!editingInst) return;
    setError(null);
    setSuccessMsg(null);
    setSavingInst(true);
    try {
      const res = await fetch("/api/a2a/institutes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instituteId: editingInst.id,
          action: "UPDATE",
          name: editInstName,
          officialName: editInstOfficial || null,
          registrarPhone: editInstPhone || null,
          website: editInstWebsite || null,
          address: editInstAddress || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update institute.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Updated institute "${editInstName}".`;
      setEditingInst(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setSavingInst(false);
    }
  }

  async function handleConfirmDeleteInstitute() {
    if (!confirmDeleteInst) return;
    setError(null);
    setSuccessMsg(null);
    setDeletingInst(true);
    try {
      const res = await fetch(
        `/api/a2a/institutes?instituteId=${confirmDeleteInst.id}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete institute.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Deleted institute "${confirmDeleteInst.name}".`;
      setConfirmDeleteInst(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setDeletingInst(false);
    }
  }

  function startEditMasterCourse(mc: MasterCourseRecord) {
    setError(null);
    setEditingCourse(mc);
    setEditMcCode(mc.code);
    setEditMcName(mc.name);
    setEditMcLevel(mc.level);
  }

  async function handleSaveMasterCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCourse) return;
    setError(null);
    setSuccessMsg(null);
    setSavingCourse(true);
    try {
      const res = await fetch("/api/master-courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          masterCourseId: editingCourse.id,
          code: editMcCode,
          name: editMcName,
          level: editMcLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update master course.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Updated master course "${editMcName}".`;
      setEditingCourse(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setSavingCourse(false);
    }
  }

  async function handleConfirmDeleteMasterCourse() {
    if (!confirmDeleteCourse) return;
    setError(null);
    setSuccessMsg(null);
    setDeletingCourse(true);
    try {
      const res = await fetch(
        `/api/master-courses?masterCourseId=${confirmDeleteCourse.id}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete master course.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Deleted master course "${confirmDeleteCourse.name}".`;
      setConfirmDeleteCourse(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setDeletingCourse(false);
    }
  }

  if (loading) {
    return (
      <div className="ui-section p-8 text-sm text-slate-500 dark:text-slate-400">
        Loading institutes...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 ui-section p-5">
        <div>
          <h2 className="text-base font-bold text-brand dark:text-slate-100">
            Manage Institutes
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Validate pending onboarding requests, manage active or paused
            institutes, and maintain the standardized course catalog.
          </p>
        </div>

        <div className="ui-tabs inline-flex flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab("PENDING")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "PENDING"
                ? "bg-brand text-white dark:bg-blue-600"
                : "text-slate-600 hover:text-brand dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Pending Validation ({pendingTotalBadge})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("VALIDATED")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "VALIDATED"
                ? "bg-brand text-white dark:bg-blue-600"
                : "text-slate-600 hover:text-brand dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Validated Institutes ({validatedTotalBadge})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("CATALOG")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "CATALOG"
                ? "bg-brand text-white dark:bg-blue-600"
                : "text-slate-600 hover:text-brand dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Course Catalog ({catalogTotalBadge})
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </p>
      )}
      {successMsg && (
        <p className="rounded-lg bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          {successMsg}
        </p>
      )}

      {/* Subsection 1: Pending Validation */}
      {subTab === "PENDING" && (
      <DataListShell>
        <div className="ui-head mb-4 flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Pending Validation ({pendingPagination.total})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Review submitted institute details and verification documents
              before approving operations.
            </p>
          </div>
          <div className="ui-actions">
            <DataListSearchInput
              value={pendingSearch}
              onChange={(next) => {
                setPendingSearch(next);
                setPendingPage(1);
              }}
              placeholder="Search pending institutes..."
            />
            <DataListStatusBadge tone="warning" label="Action Required" />
          </div>
        </div>

        <DataListContainer minWidthClass="min-w-[820px]">
          <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(180px,1.5fr)_minmax(150px,1.3fr)_120px_220px]">
            <DataListHeaderCell label="Institute" sortable />
            <DataListHeaderCell label="Contact & Location" sortable />
            <DataListHeaderCell label="Documents" />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {pending.length === 0 ? (
            <DataListEmpty
              message={
                !debouncedPendingSearch.trim()
                  ? "No institutes awaiting validation."
                  : "No pending institutes match your search."
              }
            />
          ) : (
            <DataListBody>
              {pending.map((inst) => (
                <DataListRow
                  key={inst.id}
                  columnsClass="grid-cols-[minmax(190px,2fr)_minmax(180px,1.5fr)_minmax(150px,1.3fr)_120px_220px]"
                >
                  <div className="min-w-0">
                    <DataListCell
                      primary={inst.name}
                      secondary={inst.instituteCode}
                    />
                    {inst.reviewRequired && inst.reviewComment && (
                      <p className="mt-1 line-clamp-2 rounded-md border border-amber-200 bg-amber-50/80 px-2 py-1 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                        <span className="font-bold">Review note:</span>{" "}
                        {inst.reviewComment}
                      </p>
                    )}
                  </div>
                  <DataListCell
                    primary={inst.ownerEmail || inst.officialName || "Registrar"}
                    secondary={`${inst.registrarPhone || "No phone"} · ${inst.address || "Address N/A"}`}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {inst.documents?.length > 0 ? (
                      inst.documents.map((d, idx) => (
                        <button
                          key={`${d.name}-${idx}`}
                          type="button"
                          onClick={() =>
                            setViewingDoc({
                              title: `${inst.name} — Verification Document`,
                              ownerType: "INSTITUTE",
                              ownerLabel: `${inst.name} (${inst.instituteCode})`,
                              fileName: d.name,
                              mimeType: d.mimeType,
                              url: d.url,
                            })
                          }
                          className="rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                        >
                          {inst.documents.length === 1
                            ? "View Document"
                            : `Document ${idx + 1}`}
                        </button>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">No docs</span>
                    )}
                  </div>
                  <div>
                    <DataListStatusBadge
                      tone={inst.reviewRequired ? "danger" : "warning"}
                      label={inst.reviewRequired ? "Under Review" : "Pending"}
                    />
                  </div>
                  <DataListActionsMenu
                    items={
                      canManage
                        ? [
                            {
                              label:
                                validatingId === inst.id ? "..." : "Validate",
                              tone: "primary",
                              disabled: validatingId === inst.id,
                              onClick: () => handleValidate(inst.id),
                            },
                            {
                              label: "Mark as Review",
                              onClick: () => {
                                setReviewingInst(inst);
                                setReviewComment(inst.reviewComment || "");
                                setReviewError(null);
                              },
                            },
                            {
                              label: "Configure",
                              onClick: () => startEditInstitute(inst),
                            },
                            {
                              label: "Delete",
                              tone: "danger",
                              onClick: () => setConfirmDeleteInst(inst),
                            },
                          ]
                        : []
                    }
                  />
                </DataListRow>
              ))}
            </DataListBody>
          )}
        </DataListContainer>

        <DataListPagination
          pagination={pendingPagination}
          onPageChange={setPendingPage}
          onPageSizeChange={(size) => {
            setPendingPageSize(size);
            setPendingPage(1);
          }}
          loading={fetchingPage}
        />
      </DataListShell>
      )}

      {/* Subsection 2: Validated Institutes */}
      {subTab === "VALIDATED" && (
      <DataListShell>
        <div className="ui-head mb-4 flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Validated Institutes ({validatedPagination.total})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Listed to students and permitted to add departments and courses.
              Paused institutes are hidden from student discovery.
            </p>
          </div>
          <div className="ui-actions">
            <DataListSearchInput
              value={validatedSearch}
              onChange={(next) => {
                setValidatedSearch(next);
                setValidatedPage(1);
              }}
              placeholder="Search validated institutes..."
            />
            <DataListStatusBadge tone="success" label="Active & Listed" />
          </div>
        </div>

        <DataListContainer minWidthClass="min-w-[820px]">
          <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(180px,1.5fr)_minmax(150px,1.3fr)_120px_220px]">
            <DataListHeaderCell label="Institute" sortable />
            <DataListHeaderCell label="Contact & Address" sortable />
            <DataListHeaderCell label="Documents" />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {validated.length === 0 ? (
            <DataListEmpty
              message={
                !debouncedValidatedSearch.trim()
                  ? "No validated institutes yet."
                  : "No validated institutes match your search."
              }
            />
          ) : (
            <DataListBody>
              {validated.map((inst) => {
                const isPaused = inst.isActive === false;
                return (
                  <DataListRow
                    key={inst.id}
                    columnsClass="grid-cols-[minmax(190px,2fr)_minmax(180px,1.5fr)_minmax(150px,1.3fr)_120px_220px]"
                  >
                    <DataListCell
                      primary={inst.name}
                      secondary={inst.instituteCode}
                    />
                    <DataListCell
                      primary={inst.ownerEmail || inst.officialName || "Official"}
                      secondary={inst.address || "Address N/A"}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {inst.documents?.length > 0 ? (
                        inst.documents.map((d, idx) => (
                          <button
                            key={`${d.name}-${idx}`}
                            type="button"
                            onClick={() =>
                              setViewingDoc({
                                title: `${inst.name} — Verification Document`,
                                ownerType: "INSTITUTE",
                                ownerLabel: `${inst.name} (${inst.instituteCode})`,
                                fileName: d.name,
                                mimeType: d.mimeType,
                                url: d.url,
                              })
                            }
                            className="rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                          >
                            {inst.documents.length === 1
                              ? "View Document"
                              : `Document ${idx + 1}`}
                          </button>
                        ))
                      ) : (
                        <span className="text-xs text-slate-400">No docs</span>
                      )}
                    </div>
                    <div>
                      <DataListStatusBadge
                        tone={isPaused ? "warning" : "success"}
                        label={isPaused ? "Paused" : "Validated"}
                      />
                    </div>
                    <DataListActionsMenu
                      items={
                        canManage
                          ? [
                              {
                                label:
                                  busyInstId === inst.id
                                    ? "..."
                                    : isPaused
                                      ? "Resume"
                                      : "Pause",
                                tone: isPaused ? "success" : "warning",
                                disabled: busyInstId === inst.id,
                                onClick: () => handleTogglePauseInstitute(inst),
                              },
                              {
                                label: "Configure",
                                onClick: () => startEditInstitute(inst),
                              },
                              {
                                label: "Delete",
                                tone: "danger",
                                onClick: () => setConfirmDeleteInst(inst),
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
          pagination={validatedPagination}
          onPageChange={setValidatedPage}
          onPageSizeChange={(size) => {
            setValidatedPageSize(size);
            setValidatedPage(1);
          }}
          loading={fetchingPage}
        />
      </DataListShell>
      )}

      {/* Subsection 3: Standardized Master Course Catalog */}
      {subTab === "CATALOG" && (
      <DataListShell>
        <div className="ui-head mb-4 flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Standardized Master Course Catalog ({coursePagination.total})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Institutes select their courses strictly from this approved
              catalog and may attach an optional specialization name.
            </p>
          </div>

          <div className="ui-actions">
            <DataListSearchInput
              value={courseSearch}
              onChange={(next) => {
                setCourseSearch(next);
                setCoursePage(1);
              }}
              placeholder="Search master courses..."
            />
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setShowAddMasterModal(true);
                }}
                className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                + Add Master Course
              </button>
            )}
          </div>
        </div>

        <DataListContainer minWidthClass="min-w-[640px]">
          <DataListHeader columnsClass="grid-cols-[minmax(220px,2.5fr)_150px_120px_170px]">
            <DataListHeaderCell label="Course" sortable />
            <DataListHeaderCell label="Degree Level" sortable />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {masterCourses.length === 0 ? (
            <DataListEmpty
              message={
                !debouncedCourseSearch.trim()
                  ? "No master courses added yet."
                  : "No master courses match your search."
              }
            />
          ) : (
            <DataListBody>
              {masterCourses.map((mc) => (
                <DataListRow
                  key={mc.id}
                  columnsClass="grid-cols-[minmax(220px,2.5fr)_150px_120px_170px]"
                >
                  <DataListCell primary={mc.name} secondary={`Code: ${mc.code}`} />
                  <DataListCell primary={mc.level} secondary="Standardized" />
                  <div>
                    <DataListStatusBadge tone="success" label="Active" />
                  </div>
                  <DataListActionsMenu
                    items={
                      canManage
                        ? [
                            {
                              label: "Configure",
                              onClick: () => startEditMasterCourse(mc),
                            },
                            {
                              label: "Delete",
                              tone: "danger",
                              onClick: () => setConfirmDeleteCourse(mc),
                            },
                          ]
                        : []
                    }
                  />
                </DataListRow>
              ))}
            </DataListBody>
          )}
        </DataListContainer>

        <DataListPagination
          pagination={coursePagination}
          onPageChange={setCoursePage}
          onPageSizeChange={(size) => {
            setCoursePageSize(size);
            setCoursePage(1);
          }}
          loading={fetchingPage}
        />
      </DataListShell>
      )}

      {/* Add Master Course Modal */}
      <ActionModal
        open={showAddMasterModal && canManage}
        title="Add Standardized Master Course"
        subtitle="Add an approved degree program to the global master catalog."
        maxWidthClass="max-w-lg"
        onClose={() => setShowAddMasterModal(false)}
      >
        <form onSubmit={handleAddMasterCourse} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="field-admininstitutesclient-1009" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Course Code
              </label>
              <input id="field-admininstitutesclient-1009"
                type="text"
                required
                value={mcCode}
                onChange={(e) => setMcCode(e.target.value.toUpperCase())}
                placeholder="e.g. BDS"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="field-admininstitutesclient-1022" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Degree Level
              </label>
              <select id="field-admininstitutesclient-1022"
                value={mcLevel}
                onChange={(e) => setMcLevel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="UNDERGRADUATE">Undergraduate</option>
                <option value="POSTGRADUATE">Postgraduate</option>
                <option value="DIPLOMA">Diploma</option>
                <option value="DOCTORAL">Doctoral</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="field-admininstitutesclient-1038" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Course Name
            </label>
            <input id="field-admininstitutesclient-1038"
              type="text"
              required
              value={mcName}
              onChange={(e) => setMcName(e.target.value)}
              placeholder="e.g. Bachelor of Dental Surgery"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAddMasterModal(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addingMaster}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {addingMaster ? "Adding..." : "Add Master Course"}
            </button>
          </div>
        </form>
      </ActionModal>

      {/* Configure Master Course Modal */}
      <ActionModal
        open={editingCourse !== null && canManage}
        title="Configure Master Course"
        subtitle="Update standardized course code, title, or degree level."
        maxWidthClass="max-w-lg"
        onClose={() => setEditingCourse(null)}
      >
        <form onSubmit={handleSaveMasterCourse} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="field-admininstitutesclient-1080" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Course Code
              </label>
              <input id="field-admininstitutesclient-1080"
                type="text"
                required
                value={editMcCode}
                onChange={(e) => setEditMcCode(e.target.value.toUpperCase())}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="field-admininstitutesclient-1092" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Degree Level
              </label>
              <select id="field-admininstitutesclient-1092"
                value={editMcLevel}
                onChange={(e) => setEditMcLevel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="UNDERGRADUATE">Undergraduate</option>
                <option value="POSTGRADUATE">Postgraduate</option>
                <option value="DIPLOMA">Diploma</option>
                <option value="DOCTORAL">Doctoral</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="field-admininstitutesclient-1108" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Course Name
            </label>
            <input id="field-admininstitutesclient-1108"
              type="text"
              required
              value={editMcName}
              onChange={(e) => setEditMcName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditingCourse(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCourse}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {savingCourse ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </ActionModal>

      {/* Configure Institute Modal */}
      <ActionModal
        open={editingInst !== null && canManage}
        title="Configure Institute"
        subtitle={
          editingInst
            ? `${editingInst.name} (${editingInst.instituteCode})`
            : undefined
        }
        maxWidthClass="max-w-lg"
        onClose={() => setEditingInst(null)}
      >
        <form onSubmit={handleSaveInstitute} className="space-y-4">
          <div>
            <label htmlFor="field-admininstitutesclient-1152" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Institute Name
            </label>
            <input id="field-admininstitutesclient-1152"
              type="text"
              required
              value={editInstName}
              onChange={(e) => setEditInstName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="field-admininstitutesclient-1165" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Head / VC / Registrar Name
              </label>
              <input id="field-admininstitutesclient-1165"
                type="text"
                value={editInstOfficial}
                onChange={(e) => setEditInstOfficial(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="field-admininstitutesclient-1176" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Registrar Contact
              </label>
              <input id="field-admininstitutesclient-1176"
                type="text"
                value={editInstPhone}
                onChange={(e) => setEditInstPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
          <div>
            <label htmlFor="field-admininstitutesclient-1188" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Website
            </label>
            <input id="field-admininstitutesclient-1188"
              type="text"
              value={editInstWebsite}
              onChange={(e) => setEditInstWebsite(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label htmlFor="field-admininstitutesclient-1199" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Address
            </label>
            <input id="field-admininstitutesclient-1199"
              type="text"
              value={editInstAddress}
              onChange={(e) => setEditInstAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditingInst(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingInst}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {savingInst ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </ActionModal>

      <ConfirmDeleteModal
        open={confirmDeleteInst !== null}
        title="Delete Institute"
        itemName={
          confirmDeleteInst
            ? `${confirmDeleteInst.name} (${confirmDeleteInst.instituteCode})`
            : ""
        }
        warningMessage="Deleting this institute permanently removes its courses, departments, staff memberships, and referrals. Consider pausing it instead if this is temporary."
        busy={deletingInst}
        onCancel={() => setConfirmDeleteInst(null)}
        onConfirm={() => void handleConfirmDeleteInstitute()}
      />

      <ConfirmDeleteModal
        open={confirmDeleteCourse !== null}
        title="Delete Master Course"
        itemName={
          confirmDeleteCourse
            ? `${confirmDeleteCourse.name} (${confirmDeleteCourse.code})`
            : ""
        }
        warningMessage="Removing a standardized master course may affect new institute course selections and scholarship eligibility links."
        busy={deletingCourse}
        onCancel={() => setConfirmDeleteCourse(null)}
        onConfirm={() => void handleConfirmDeleteMasterCourse()}
      />

      <ActionModal
        open={reviewingInst !== null}
        title="Mark Institute Application for Review"
        subtitle={
          reviewingInst
            ? `${reviewingInst.name} (${reviewingInst.instituteCode})`
            : undefined
        }
        onClose={() => {
          setReviewingInst(null);
          setReviewError(null);
        }}
      >
        <form onSubmit={handleMarkInstituteReview} noValidate className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            The institute will be asked to update and re-submit their onboarding
            form. Your comment below will be shown to them during re-application
            only.
          </p>
          <div>
            <label htmlFor="field-admininstitutesclient-1276" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Reviewer Comment (Required)
            </label>
            <textarea id="field-admininstitutesclient-1276"
              rows={4}
              required
              value={reviewComment}
              onChange={(e) => {
                setReviewComment(e.target.value);
                if (reviewError) setReviewError(null);
              }}
              placeholder="Explain what needs to be corrected or re-uploaded..."
              className={`w-full rounded-lg border bg-white px-3 py-2 text-xs focus:outline-none dark:bg-slate-900 ${
                reviewError
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600 dark:border-slate-700"
              }`}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setReviewingInst(null);
                setReviewError(null);
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingReview}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              {submittingReview ? "Submitting..." : "Confirm Mark as Review"}
            </button>
          </div>
          {reviewError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {reviewError}
            </p>
          )}
        </form>
      </ActionModal>

      <PortalDocumentModal
        doc={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />
    </div>
  );
}
