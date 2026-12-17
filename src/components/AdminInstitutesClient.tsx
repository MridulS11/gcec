"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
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
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Pending Validation ({pending.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Review submitted institute details and verification documents
              before approving operations.
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
            Action Required
          </span>
        </div>

        {pending.length === 0 ? (
          <p className="py-6 text-sm text-slate-500">
            No institutes awaiting validation.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {pending.map((inst) => (
              <div
                key={inst.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:flex-row md:items-center"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[#0B1F3A]">
                      {inst.name}
                    </h3>
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 border border-slate-200">
                      {inst.instituteCode}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {inst.officialName || "Official"} · {inst.ownerEmail} ·{" "}
                    Registrar: {inst.registrarPhone || "N/A"} · {inst.address}
                  </p>
                  {inst.documents?.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {inst.documents.map((d, idx) => (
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
                          className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          View: {d.name} (
                          {(d.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {canManage && (
                  <button
                    type="button"
                    disabled={validatingId === inst.id}
                    onClick={() => handleValidate(inst.id)}
                    className="shrink-0 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                  >
                    {validatingId === inst.id
                      ? "Validating..."
                      : "Validate & Approve"}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Subsection 2: Validated Institutes */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Validated Institutes ({validated.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Listed to students and permitted to add departments and courses.
            </p>
          </div>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            Active &amp; Listed
          </span>
        </div>

        {validated.length === 0 ? (
          <p className="py-6 text-sm text-slate-500">
            No validated institutes yet.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {validated.map((inst) => (
              <div
                key={inst.id}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0B1F3A]">
                    {inst.name}
                  </h3>
                  <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                    {inst.instituteCode}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {inst.officialName} · {inst.ownerEmail}
                </p>
                <p className="mt-1 text-xs text-slate-500">{inst.address}</p>
                {inst.documents?.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2 border-t border-slate-100 pt-2.5">
                    {inst.documents.map((d, idx) => (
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
                        className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                      >
                        View: {d.name} (
                        {(d.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Subsection 3: Standardized Master Course Catalog */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Standardized Master Course Catalog ({masterCourses.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Institutes select their courses strictly from this approved
              catalog and may attach an optional specialization name.
            </p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-800">
            Standardized Catalog
          </span>
        </div>

        {canManage && (
          <form
            onSubmit={handleAddMasterCourse}
            className="mt-4 grid gap-2.5 sm:grid-cols-4"
          >
            <input
              type="text"
              required
              value={mcCode}
              onChange={(e) => setMcCode(e.target.value.toUpperCase())}
              placeholder="Code (e.g. BDS)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs uppercase"
            />
            <input
              type="text"
              required
              value={mcName}
              onChange={(e) => setMcName(e.target.value)}
              placeholder="Course Name (e.g. Bachelor of Dental Surgery)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:col-span-2"
            />
            <div className="flex gap-2">
              <select
                value={mcLevel}
                onChange={(e) => setMcLevel(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="UNDERGRADUATE">Undergraduate</option>
                <option value="POSTGRADUATE">Postgraduate</option>
                <option value="DIPLOMA">Diploma</option>
                <option value="DOCTORAL">Doctoral</option>
              </select>
              <button
                type="submit"
                disabled={addingMaster}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {masterCourses.map((mc) => (
            <div
              key={mc.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs"
            >
              <div>
                <p className="font-semibold text-[#0B1F3A]">{mc.name}</p>
                <p className="text-[10px] font-bold uppercase text-slate-400">
                  {mc.level}
                </p>
              </div>
              <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 border border-slate-200">
                {mc.code}
              </span>
            </div>
          ))}
        </div>
      </section>

      <PortalDocumentModal
        doc={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />
    </div>
  );
}
