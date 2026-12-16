"use client";

import { useCallback, useEffect, useState } from "react";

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

export function AdminInstitutesClient() {
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<InstituteItem[]>([]);
  const [validated, setValidated] = useState<InstituteItem[]>([]);
  const [validatingId, setValidatingId] = useState<number | null>(null);

  const loadInstitutes = useCallback(async () => {
    try {
      const res = await fetch("/api/a2a/institutes");
      const data = await res.json();
      if (res.ok) {
        setPending(data.pending || []);
        setValidated(data.validated || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInstitutes();
  }, [loadInstitutes]);

  async function handleValidate(instituteId: number) {
    setValidatingId(instituteId);
    try {
      const res = await fetch("/api/a2a/institutes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instituteId, action: "VALIDATE" }),
      });
      if (res.ok) {
        await loadInstitutes();
      }
    } finally {
      setValidatingId(null);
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
                        <span
                          key={`${d.name}-${idx}`}
                          className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800"
                        >
                          {d.name} ({(d.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                        </span>
                      ))}
                    </div>
                  )}
                </div>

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
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
