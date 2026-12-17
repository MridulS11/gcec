"use client";

import { useCallback, useEffect, useState } from "react";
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
  documents: DocItem[];
}

interface MasterCourseRecord {
  id: number;
  code: string;
  name: string;
  level: string;
}

export function AdminInstitutesClient({
  canManage = true,
  onActivity,
}: {
  canManage?: boolean;
  onActivity?: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<InstituteItem[]>([]);
  const [validated, setValidated] = useState<InstituteItem[]>([]);
  const [masterCourses, setMasterCourses] = useState<MasterCourseRecord[]>([]);
  const [validatingId, setValidatingId] = useState<number | null>(null);

  // Add Master Course State
  const [mcCode, setMcCode] = useState("");
  const [mcName, setMcName] = useState("");
  const [mcLevel, setMcLevel] = useState("UNDERGRADUATE");
  const [addingMaster, setAddingMaster] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<PortalDocumentItem | null>(null);

  const loadInstitutes = useCallback(async () => {
    try {
      const [instRes, mcRes] = await Promise.all([
        fetch("/api/a2a/institutes", { cache: "no-store" }),
        fetch("/api/master-courses", { cache: "no-store" }),
      ]);
      const instData = await instRes.json();
      const mcData = await mcRes.json();
      if (instRes.ok) {
        setPending(instData.pending || []);
        setValidated(instData.validated || []);
      }
      if (mcRes.ok) {
        setMasterCourses(mcData.masterCourses || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInstitutes();
  }, [loadInstitutes]);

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
      const addedLabel = `Added "${data.masterCourse?.name || mcName}" to standardized catalog.`;
      setSuccessMsg(addedLabel);
      showSnackbar(addedLabel);
      await loadInstitutes();
      if (onActivity) await onActivity();
    } finally {
      setAddingMaster(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading institutes...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {error && (
        <p className="rounded-lg bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}
      {successMsg && (
        <p className="rounded-lg bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {successMsg}
        </p>
      )}

      {/* Subsection 1: Pending Validation */}
      <DataListShell>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Pending Validation ({pending.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Review submitted institute details and verification documents
              before approving operations.
            </p>
          </div>
          <DataListStatusBadge tone="warning" label="Action Required" />
        </div>

        <DataListContainer minWidthClass="min-w-[780px]">
          <DataListHeader columnsClass="grid-cols-[minmax(200px,2fr)_minmax(180px,1.5fr)_minmax(160px,1.4fr)_130px_140px]">
            <DataListHeaderCell label="Institute" sortable />
            <DataListHeaderCell label="Contact & Location" sortable />
            <DataListHeaderCell label="Documents" />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Action" alignRight />
          </DataListHeader>

          {pending.length === 0 ? (
            <DataListEmpty message="No institutes awaiting validation." />
          ) : (
            <DataListBody>
              {pending.map((inst) => (
                <DataListRow
                  key={inst.id}
                  columnsClass="grid-cols-[minmax(200px,2fr)_minmax(180px,1.5fr)_minmax(160px,1.4fr)_130px_140px]"
                >
                  <DataListCell
                    primary={inst.name}
                    secondary={inst.instituteCode}
                  />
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
                              fileName: d.name,
                              mimeType: d.mimeType,
                              url: d.url,
                            })
                          }
                          className="rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                        >
                          {d.name} ({(d.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                        </button>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">No docs</span>
                    )}
                  </div>
                  <div>
                    <DataListStatusBadge tone="warning" label="Pending" />
                  </div>
                  <div className="flex justify-end">
                    {canManage ? (
                      <button
                        type="button"
                        disabled={validatingId === inst.id}
                        onClick={() => handleValidate(inst.id)}
                        className="rounded-xl bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        {validatingId === inst.id
                          ? "Validating..."
                          : "Validate"}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">View only</span>
                    )}
                  </div>
                </DataListRow>
              ))}
            </DataListBody>
          )}
        </DataListContainer>
      </DataListShell>

      {/* Subsection 2: Validated Institutes */}
      <DataListShell>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Validated Institutes ({validated.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Listed to students and permitted to add departments and courses.
            </p>
          </div>
          <DataListStatusBadge tone="success" label="Active & Listed" />
        </div>

        <DataListContainer minWidthClass="min-w-[720px]">
          <DataListHeader columnsClass="grid-cols-[minmax(200px,2fr)_minmax(180px,1.6fr)_minmax(170px,1.4fr)_130px]">
            <DataListHeaderCell label="Institute" sortable />
            <DataListHeaderCell label="Contact & Address" sortable />
            <DataListHeaderCell label="Documents" />
            <DataListHeaderCell label="Status" sortable />
          </DataListHeader>

          {validated.length === 0 ? (
            <DataListEmpty message="No validated institutes yet." />
          ) : (
            <DataListBody>
              {validated.map((inst) => (
                <DataListRow
                  key={inst.id}
                  columnsClass="grid-cols-[minmax(200px,2fr)_minmax(180px,1.6fr)_minmax(170px,1.4fr)_130px]"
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
                              fileName: d.name,
                              mimeType: d.mimeType,
                              url: d.url,
                            })
                          }
                          className="rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                        >
                          {d.name} ({(d.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                        </button>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">No docs</span>
                    )}
                  </div>
                  <div>
                    <DataListStatusBadge tone="success" label="Validated" />
                  </div>
                </DataListRow>
              ))}
            </DataListBody>
          )}
        </DataListContainer>
      </DataListShell>

      {/* Subsection 3: Standardized Master Course Catalog */}
      <DataListShell>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Standardized Master Course Catalog ({masterCourses.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Institutes select their courses strictly from this approved
              catalog and may attach an optional specialization name.
            </p>
          </div>
          <DataListStatusBadge tone="info" label="Standardized Catalog" />
        </div>

        {canManage && (
          <form
            onSubmit={handleAddMasterCourse}
            className="mb-5 grid gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900/40"
          >
            <input
              type="text"
              required
              value={mcCode}
              onChange={(e) => setMcCode(e.target.value.toUpperCase())}
              placeholder="Code (e.g. BDS)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="text"
              required
              value={mcName}
              onChange={(e) => setMcName(e.target.value)}
              placeholder="Course Name (e.g. Bachelor of Dental Surgery)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="flex gap-2">
              <select
                value={mcLevel}
                onChange={(e) => setMcLevel(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="UNDERGRADUATE">Undergraduate</option>
                <option value="POSTGRADUATE">Postgraduate</option>
                <option value="DIPLOMA">Diploma</option>
                <option value="DOCTORAL">Doctoral</option>
              </select>
              <button
                type="submit"
                disabled={addingMaster}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <DataListContainer minWidthClass="min-w-[540px]">
          <DataListHeader columnsClass="grid-cols-[minmax(240px,2.5fr)_160px_140px]">
            <DataListHeaderCell label="Course" sortable />
            <DataListHeaderCell label="Degree Level" sortable />
            <DataListHeaderCell label="Status" sortable />
          </DataListHeader>

          {masterCourses.length === 0 ? (
            <DataListEmpty message="No master courses added yet." />
          ) : (
            <DataListBody>
              {masterCourses.map((mc) => (
                <DataListRow
                  key={mc.id}
                  columnsClass="grid-cols-[minmax(240px,2.5fr)_160px_140px]"
                >
                  <DataListCell primary={mc.name} secondary={`Code: ${mc.code}`} />
                  <DataListCell primary={mc.level} secondary="Standardized" />
                  <div>
                    <DataListStatusBadge tone="success" label="Active" />
                  </div>
                </DataListRow>
              ))}
            </DataListBody>
          )}
        </DataListContainer>
      </DataListShell>

      <PortalDocumentModal
        doc={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />
    </div>
  );
}
