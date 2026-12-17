"use client";

import { useCallback, useEffect, useState } from "react";

interface StudentReferralItem {
  id: number;
  studentId: number;
  instituteId: number;
  instituteName: string;
  instituteCode: string;
  scholarshipId: number | null;
  scholarshipTitle: string | null;
  scholarshipPercentage: number | null;
  status: string;
  referredAt: string;
  offeredAt: string | null;
  acceptedAt: string | null;
}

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
  referrals: StudentReferralItem[];
  applicationStatus:
    | "PENDING"
    | "VERIFIED"
    | "REFERRED"
    | "OFFERED"
    | "ACCEPTED";
}

interface ValidatedInstitute {
  id: number;
  instituteCode: string;
  name: string;
}

interface ScholarshipOption {
  id: number;
  title: string;
  percentage: number;
}

const STATUS_BADGE: Record<
  StudentRecord["applicationStatus"],
  { label: string; style: string }
> = {
  PENDING: {
    label: "Pending Approval",
    style: "bg-amber-100 text-amber-900 border-amber-200",
  },
  VERIFIED: {
    label: "Verified",
    style: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  REFERRED: {
    label: "Referred",
    style: "bg-blue-50 text-blue-800 border-blue-200",
  },
  OFFERED: {
    label: "Offered",
    style: "bg-purple-50 text-purple-800 border-purple-200",
  },
  ACCEPTED: {
    label: "Accepted",
    style: "bg-[#0B1F3A] text-amber-300 border-[#0B1F3A]",
  },
};

export function AdminStudentsClient({
  canManage = true,
  onActivity,
}: {
  canManage?: boolean;
  onActivity?: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<"APPLICATIONS" | "VERIFIED">(
    "APPLICATIONS",
  );
  const [pending, setPending] = useState<StudentRecord[]>([]);
  const [validated, setValidated] = useState<StudentRecord[]>([]);
  const [institutes, setInstitutes] = useState<ValidatedInstitute[]>([]);
  const [scholarships, setScholarships] = useState<ScholarshipOption[]>([]);
  const [expandedPendingId, setExpandedPendingId] = useState<number | null>(
    null,
  );
  const [expandedValidatedId, setExpandedValidatedId] = useState<number | null>(
    null,
  );
  const [selectedInstIdsByStudent, setSelectedInstIdsByStudent] = useState<
    Record<number, number[]>
  >({});
  const [selectedScholarshipByStudent, setSelectedScholarshipByStudent] =
    useState<Record<number, number>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    try {
      const res = await fetch("/api/a2a/students", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setPending(data.pending || []);
        setValidated(data.validated || []);
        setInstitutes(data.validatedInstitutes || []);
        setScholarships(data.scholarships || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  async function handleValidate(studentId: number) {
    setError(null);
    setSuccessMsg(null);
    setBusyId(studentId);
    try {
      const res = await fetch("/api/a2a/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "VALIDATE", studentId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to approve student.");
        return;
      }
      setExpandedPendingId(null);
      setSuccessMsg("Student application approved and moved to Verified Students.");
      await loadStudents();
      if (onActivity) await onActivity();
    } finally {
      setBusyId(null);
    }
  }

  function toggleInstSelection(studentId: number, instituteId: number) {
    setSelectedInstIdsByStudent((prev) => {
      const current = prev[studentId] ?? [];
      const next = current.includes(instituteId)
        ? current.filter((id) => id !== instituteId)
        : [...current, instituteId];
      return { ...prev, [studentId]: next };
    });
  }

  async function handleRefer(studentId: number) {
    setError(null);
    setSuccessMsg(null);
    const selectedIds = selectedInstIdsByStudent[studentId] ?? [];
    if (selectedIds.length === 0) {
      setError("Please select at least one validated institute to refer.");
      return;
    }

    const scholarshipId = selectedScholarshipByStudent[studentId] || null;
    setBusyId(studentId);
    try {
      const res = await fetch("/api/a2a/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REFER",
          studentId,
          instituteIds: selectedIds,
          scholarshipId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to refer student.");
        return;
      }
      setSelectedInstIdsByStudent((prev) => ({ ...prev, [studentId]: [] }));
      setSuccessMsg("Student referred to selected institute(s).");
      await loadStudents();
      if (onActivity) await onActivity();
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-[#0B1F3A]">
            Manage Students
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Review student applications for verification and refer verified
            students to institutes with scholarships.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubTab("APPLICATIONS")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "APPLICATIONS"
                ? "bg-[#0B1F3A] text-white"
                : "text-slate-600 hover:text-[#0B1F3A]"
            }`}
          >
            Applications ({pending.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("VERIFIED")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "VERIFIED"
                ? "bg-[#0B1F3A] text-white"
                : "text-slate-600 hover:text-[#0B1F3A]"
            }`}
          >
            Verified Students ({validated.length})
          </button>
        </div>
      </div>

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

      {/* SUBSECTION 1: APPLICATIONS (Pending Approval) */}
      {subTab === "APPLICATIONS" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-[#0B1F3A]">
                Student Applications ({pending.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Inspect personal information and merit credentials before
                approving the applicant.
              </p>
            </div>
            <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
              Pending Approval
            </span>
          </div>

          {pending.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">
              All student applications have been approved.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
              {pending.map((s) => {
                const isOpen = expandedPendingId === s.id;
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
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Pending Approval
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {s.email}
                        </p>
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
                        {canManage && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleValidate(s.id)}
                            className="rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                          >
                            {busyId === s.id
                              ? "Approving..."
                              : "Approve Student"}
                          </button>
                        )}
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
                              <div
                                key={k}
                                className="flex justify-between gap-4"
                              >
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
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                            Merit Credentials
                          </p>
                          <dl className="mt-2 space-y-1 text-xs">
                            {Object.entries(s.meritCredentials).map(
                              ([k, v]) => (
                                <div
                                  key={k}
                                  className="flex justify-between gap-4"
                                >
                                  <dt className="capitalize text-slate-500">
                                    {k}
                                  </dt>
                                  <dd className="font-semibold text-slate-800 break-all">
                                    {v}
                                  </dd>
                                </div>
                              ),
                            )}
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
      )}

      {/* SUBSECTION 2: VERIFIED STUDENTS (Full Profile, Status & Institute+Scholarship Referral) */}
      {subTab === "VERIFIED" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-[#0B1F3A]">
                Verified Students ({validated.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Inspect full student profiles, track referral/offer status
                (Verified → Referred → Offered → Accepted), and refer to
                institutes with scholarships.
              </p>
            </div>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Verified &amp; Referral Desk
            </span>
          </div>

          {validated.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">
              No verified students yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
              {validated.map((s) => {
                const isOpen = expandedValidatedId === s.id;
                const badge = STATUS_BADGE[s.applicationStatus];
                const selectedInsts = selectedInstIdsByStudent[s.id] ?? [];
                const selectedSchId = selectedScholarshipByStudent[s.id] ?? 0;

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
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                          {s.referrals?.length > 0 && (
                            <span className="rounded bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
                              {s.referrals.length} institute referral
                              {s.referrals.length === 1 ? "" : "s"}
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
                        {isOpen ? "Hide Full Profile" : "View Full Profile & Refer"}
                      </button>
                    </div>

                    {isOpen && (
                      <div className="mt-4 space-y-5 rounded-xl border border-slate-100 bg-slate-50 p-4">
                        {/* Full Profile Breakdown */}
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">
                              Personal Information
                            </p>
                            <dl className="mt-2 space-y-1 text-xs">
                              {Object.entries(s.personalInfo).map(([k, v]) => (
                                <div
                                  key={k}
                                  className="flex justify-between gap-4"
                                >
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

                          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                              Merit Credentials
                            </p>
                            <dl className="mt-2 space-y-1 text-xs">
                              {Object.entries(s.meritCredentials).map(
                                ([k, v]) => (
                                  <div
                                    key={k}
                                    className="flex justify-between gap-4"
                                  >
                                    <dt className="capitalize text-slate-500">
                                      {k}
                                    </dt>
                                    <dd className="font-semibold text-slate-800 break-all">
                                      {v}
                                    </dd>
                                  </div>
                                ),
                              )}
                            </dl>
                          </div>

                          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                              Complete Educational Information
                            </p>
                            <dl className="mt-2 space-y-1 text-xs">
                              {Object.entries(s.educationalInfo).map(
                                ([k, v]) => (
                                  <div
                                    key={k}
                                    className="flex justify-between gap-4"
                                  >
                                    <dt className="capitalize text-slate-500">
                                      {k}
                                    </dt>
                                    <dd className="font-semibold text-slate-800 break-all">
                                      {v}
                                    </dd>
                                  </div>
                                ),
                              )}
                            </dl>
                          </div>

                          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                                Course &amp; Subject Preferences
                              </p>
                              <p className="mt-1 font-semibold text-slate-800">
                                {s.coursePreference}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {s.subjectPreferences?.map((sub) => (
                                  <span
                                    key={sub}
                                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                                  >
                                    {sub}
                                  </span>
                                ))}
                              </div>
                            </div>
                            {s.institutePreferences?.length > 0 && (
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                  Student&apos;s Preferred Institutes
                                </p>
                                <ul className="mt-1 space-y-0.5 text-slate-700">
                                  {s.institutePreferences.map((ip) => (
                                    <li key={ip}>• {ip}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Existing Referrals & Offers Status */}
                        {s.referrals?.length > 0 && (
                          <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
                            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">
                              Institute Referrals &amp; Offer Tracking
                            </p>
                            <div className="divide-y divide-slate-100">
                              {s.referrals.map((ref) => (
                                <div
                                  key={`${ref.id}-${ref.instituteId}`}
                                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                                >
                                  <div>
                                    <span className="font-bold text-[#0B1F3A]">
                                      {ref.instituteName}
                                    </span>{" "}
                                    <span className="font-mono text-[11px] text-slate-500">
                                      ({ref.instituteCode})
                                    </span>
                                    {ref.scholarshipTitle && (
                                      <span className="ml-2 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 border border-amber-200">
                                        {ref.scholarshipTitle} (
                                        {ref.scholarshipPercentage}%)
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                      ref.status === "ACCEPTED"
                                        ? "bg-[#0B1F3A] text-amber-300"
                                        : ref.status === "OFFERED"
                                          ? "bg-purple-100 text-purple-900"
                                          : ref.status === "DECLINED"
                                            ? "bg-slate-100 text-slate-500"
                                            : "bg-blue-100 text-blue-800"
                                    }`}
                                  >
                                    {ref.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Multi-Institute + Scholarship Referral Controls */}
                        {canManage && (
                          <div className="space-y-3 rounded-lg border border-blue-200 bg-white p-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">
                              Refer Student to Validated Institute(s) with
                              Scholarship
                            </p>

                            <div className="grid gap-4 md:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                  Select Validated Institutes
                                </label>
                                <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5 text-xs">
                                  {institutes.length === 0 ? (
                                    <p className="text-slate-400">
                                      No validated institutes available.
                                    </p>
                                  ) : (
                                    institutes.map((inst) => (
                                      <label
                                        key={inst.id}
                                        className="flex cursor-pointer items-center gap-2 text-slate-700"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={selectedInsts.includes(
                                            inst.id,
                                          )}
                                          onChange={() =>
                                            toggleInstSelection(s.id, inst.id)
                                          }
                                          className="accent-[#0B1F3A]"
                                        />
                                        <span>
                                          {inst.name}{" "}
                                          <span className="font-mono text-[10px] text-slate-500">
                                            ({inst.instituteCode})
                                          </span>
                                        </span>
                                      </label>
                                    ))
                                  )}
                                </div>
                              </div>

                              <div className="space-y-3">
                                <div>
                                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                    Attach Scholarship Scheme
                                  </label>
                                  <select
                                    value={selectedSchId}
                                    onChange={(e) =>
                                      setSelectedScholarshipByStudent(
                                        (prev) => ({
                                          ...prev,
                                          [s.id]: Number(e.target.value),
                                        }),
                                      )
                                    }
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                                  >
                                    <option value={0}>
                                      No scholarship / Merit Seat Only
                                    </option>
                                    {scholarships.map((sch) => (
                                      <option key={sch.id} value={sch.id}>
                                        {sch.title} ({sch.percentage}%)
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <button
                                  type="button"
                                  disabled={
                                    busyId === s.id ||
                                    institutes.length === 0 ||
                                    selectedInsts.length === 0
                                  }
                                  onClick={() => handleRefer(s.id)}
                                  className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                                >
                                  {busyId === s.id
                                    ? "Referring..."
                                    : `Refer to ${selectedInsts.length || 0} Institute(s)`}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
