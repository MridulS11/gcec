"use client";

import { useCallback, useEffect, useState } from "react";

interface StudentRecord {
  id: number;
  applicantId: string;
  fullName: string;
  email: string;
  isValidated: boolean;
  personalInfo: Record<string, string>;
  meritCredentials: Record<string, string>;
  educationalInfo: Record<string, string>;
  coursePreference: string;
  subjectPreferences: string[];
  institutePreferences: string[];
  referredInstituteId: number | null;
}

interface ValidatedInstitute {
  id: number;
  instituteCode: string;
  name: string;
}

export function AdminStudentsClient() {
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<StudentRecord[]>([]);
  const [validated, setValidated] = useState<StudentRecord[]>([]);
  const [institutes, setInstitutes] = useState<ValidatedInstitute[]>([]);
  const [expandedPendingId, setExpandedPendingId] = useState<number | null>(null);
  const [expandedValidatedId, setExpandedValidatedId] = useState<number | null>(null);
  const [selectedInstByStudent, setSelectedInstByStudent] = useState<
    Record<number, number>
  >({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadStudents = useCallback(async () => {
    try {
      const res = await fetch("/api/a2a/students");
      const data = await res.json();
      if (res.ok) {
        setPending(data.pending || []);
        setValidated(data.validated || []);
        setInstitutes(data.validatedInstitutes || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  async function handleValidate(studentId: number) {
    setBusyId(studentId);
    try {
      const res = await fetch("/api/a2a/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "VALIDATE", studentId }),
      });
      if (res.ok) {
        setExpandedPendingId(null);
        await loadStudents();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRefer(studentId: number) {
    const instituteId =
      selectedInstByStudent[studentId] ?? institutes[0]?.id ?? 0;
    if (!instituteId) return;

    setBusyId(studentId);
    try {
      const res = await fetch("/api/a2a/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REFER", studentId, instituteId }),
      });
      if (res.ok) {
        await loadStudents();
      }
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading students...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Subsection 1: Pending Validation (Personal Info & Merit Credentials Only) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Pending Validation ({pending.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Expand a student to verify Personal Information and Merit
              Credentials before validation.
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
            Not Validated
          </span>
        </div>

        {pending.length === 0 ? (
          <p className="py-6 text-sm text-slate-500">
            All students have been validated.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
            {pending.map((s) => {
              const isOpen = expandedPendingId === s.id;
              return (
                <div key={s.id} className="bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#0B1F3A]">
                          {s.fullName}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                          {s.applicantId}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Pending Validation
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">{s.email}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPendingId(isOpen ? null : s.id)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {isOpen ? "Hide Details" : "Inspect Personal & Merit"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => handleValidate(s.id)}
                        className="rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                      >
                        {busyId === s.id ? "Validating..." : "Validate Student"}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-4 grid gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4 md:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                          Personal Information
                        </p>
                        <dl className="mt-2 space-y-1 text-xs">
                          {Object.entries(s.personalInfo).map(([k, v]) => (
                            <div key={k} className="flex justify-between gap-4">
                              <dt className="capitalize text-slate-500">{k}</dt>
                              <dd className="font-semibold text-slate-800">
                                {v}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                          Merit Credentials
                        </p>
                        <dl className="mt-2 space-y-1 text-xs">
                          {Object.entries(s.meritCredentials).map(([k, v]) => (
                            <div key={k} className="flex justify-between gap-4">
                              <dt className="capitalize text-slate-500">{k}</dt>
                              <dd className="font-semibold text-slate-800">
                                {v}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Subsection 2: Validated Students (Full Education, Preferences & Institute Referral) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Validated Students ({validated.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              View complete educational history, course, subject, and institute
              preferences, and refer students to validated institutes.
            </p>
          </div>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            Validated
          </span>
        </div>

        {validated.length === 0 ? (
          <p className="py-6 text-sm text-slate-500">
            No validated students yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
            {validated.map((s) => {
              const isOpen = expandedValidatedId === s.id;
              const referredInst = institutes.find(
                (i) => i.id === s.referredInstituteId,
              );

              return (
                <div key={s.id} className="bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0B1F3A]">
                          {s.fullName}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                          {s.applicantId}
                        </span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Validated
                        </span>
                        {referredInst && (
                          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-800">
                            Referred → {referredInst.instituteCode}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {s.email} · {s.coursePreference}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedValidatedId(isOpen ? null : s.id)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {isOpen
                        ? "Hide Dossier"
                        : "Education, Preferences & Refer"}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="mt-4 space-y-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                            Complete Educational Information
                          </p>
                          <dl className="mt-2 space-y-1 text-xs">
                            {Object.entries(s.educationalInfo).map(([k, v]) => (
                              <div key={k} className="flex justify-between gap-4">
                                <dt className="capitalize text-slate-500">
                                  {k}
                                </dt>
                                <dd className="font-semibold text-slate-800">
                                  {v}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>

                        <div className="space-y-3 text-xs">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                              Course Preference
                            </p>
                            <p className="mt-1 font-semibold text-slate-800">
                              {s.coursePreference}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                              Subject Preferences
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {s.subjectPreferences.map((sub) => (
                                <span
                                  key={sub}
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                                >
                                  {sub}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                              Institute Preferences (Course &amp; Subject Based)
                            </p>
                            <ul className="mt-1 space-y-0.5 font-medium text-slate-700">
                              {s.institutePreferences.map((inst) => (
                                <li key={inst}>• {inst}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>

                      {/* Refer to Institute Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
                        <div className="text-xs">
                          <span className="font-bold text-[#0B1F3A]">
                            Refer to Validated Institute:
                          </span>{" "}
                          {referredInst ? (
                            <span className="text-blue-700 font-semibold">
                              Currently referred to {referredInst.name} (
                              {referredInst.instituteCode})
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              Select an approved institute to forward this
                              dossier.
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={
                              selectedInstByStudent[s.id] ??
                              institutes[0]?.id ??
                              0
                            }
                            onChange={(e) =>
                              setSelectedInstByStudent((prev) => ({
                                ...prev,
                                [s.id]: Number(e.target.value),
                              }))
                            }
                            disabled={institutes.length === 0}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          >
                            {institutes.length === 0 ? (
                              <option value={0}>No validated institutes</option>
                            ) : (
                              institutes.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.name} ({inst.instituteCode})
                                </option>
                              ))
                            )}
                          </select>
                          <button
                            type="button"
                            disabled={
                              busyId === s.id || institutes.length === 0
                            }
                            onClick={() => handleRefer(s.id)}
                            className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                          >
                            {busyId === s.id
                              ? "Referring..."
                              : referredInst
                                ? "Update Referral"
                                : "Refer to Institute"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
