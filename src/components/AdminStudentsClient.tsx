"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import {
  PortalDocumentModal,
  type PortalDocumentItem,
} from "./PortalDocumentModal";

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

interface AppliedInstituteItem {
  id: number;
  instituteCode: string;
  name: string;
  city?: string;
  country?: string;
}

interface AppliedCourseItem {
  key: string;
  courseId?: number;
  masterCourseId?: number | null;
  code: string;
  title: string;
  instituteName?: string;
  instituteCode?: string;
}

interface AppliedScholarshipItem {
  id: number;
  title: string;
  percentage: number;
}

interface AppliedMappingItem {
  key: string;
  instituteId: number;
  instituteName: string;
  instituteCode: string;
  courseId: number;
  courseCode: string;
  courseTitle: string;
  masterCourseId?: number | null;
  scholarshipId?: number | null;
  scholarshipTitle?: string | null;
  scholarshipPercentage?: number | null;
}

interface AppliedPreferencesData {
  mappings?: AppliedMappingItem[];
  institutes: AppliedInstituteItem[];
  courses: AppliedCourseItem[];
  scholarships: AppliedScholarshipItem[];
  appliedAt: string | null;
}

interface StudentCertificationRecord {
  id: string;
  title: string;
  issuer: string;
  year?: string;
  document?: {
    name: string;
    sizeBytes: number;
    mimeType: string;
    url: string;
  } | null;
}

interface StudentExtracurricularRecord {
  id: string;
  activity: string;
  roleOrAchievement?: string;
  year?: string;
}

interface StudentRecord {
  id: number;
  applicantId: string;
  fullName: string;
  email: string;
  isValidated: boolean;
  personalInfo: Record<string, string>;
  meritCredentials: Record<string, unknown>;
  educationalInfo: Record<string, string>;
  coursePreference: string;
  subjectPreferences: string[];
  institutePreferences: string[];
  appliedPreferences?: AppliedPreferencesData;
  referredInstituteId: number | null;
  referrals: StudentReferralItem[];
  applicationStatus:
    | "PENDING"
    | "VERIFIED"
    | "REFERRED"
    | "OFFERED"
    | "ACCEPTED";
}

function isUrlLike(val: string | undefined | null): boolean {
  if (!val) return false;
  return /^(https?:\/\/|pending-storage:\/\/|data:)/i.test(val.trim());
}

function splitSubjectList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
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
  const [expandedSubjects, setExpandedSubjects] = useState<
    Record<string, boolean>
  >({});
  const [viewingDoc, setViewingDoc] = useState<PortalDocumentItem | null>(null);

  function toggleSubjects(key: string) {
    setExpandedSubjects((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function renderPersonalCard(s: StudentRecord) {
    const p = s.personalInfo || {};
    const rows: { label: string; value: string }[] = [
      { label: "Full Name", value: s.fullName },
      { label: "Date of Birth", value: p.dateOfBirth || "" },
      { label: "Nationality", value: p.nationality || "" },
      { label: "Passport / ID No.", value: p.passportNo || "" },
      { label: "Phone", value: p.phone || "" },
    ].filter((r) => Boolean(r.value) && !isUrlLike(r.value));

    const knownKeys = new Set([
      "dateOfBirth",
      "nationality",
      "passportNo",
      "phone",
    ]);
    for (const [k, v] of Object.entries(p)) {
      if (!knownKeys.has(k) && v && !isUrlLike(v)) {
        rows.push({ label: k, value: v });
      }
    }

    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">
          Personal Information
        </p>
        <dl className="mt-2 space-y-1.5 text-xs">
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-4">
              <dt className="text-slate-500">{r.label}</dt>
              <dd className="text-right font-semibold text-slate-800">
                {r.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  function renderEducationCards(s: StudentRecord) {
    const edu = s.educationalInfo || {};
    const secSubjects = splitSubjectList(edu.secondarySubjects);
    const gradSubjects = splitSubjectList(edu.graduationSubjects);
    const hasSecondary = Boolean(
      edu.secondarySchool ||
        edu.secondaryPassingYear ||
        edu.secondaryOverallScore ||
        secSubjects.length > 0 ||
        edu.secondaryTranscriptUrl,
    );
    const hasGraduation = Boolean(
      edu.graduationDegree ||
        edu.graduationInstitution ||
        edu.graduationYear ||
        edu.graduationOverallScore ||
        gradSubjects.length > 0 ||
        edu.graduationTranscriptUrl ||
        edu.university,
    );

    const legacyExtraEntries = Object.entries(edu).filter(
      ([k, v]) =>
        ![
          "secondarySchool",
          "secondaryPassingYear",
          "secondaryOverallScore",
          "secondarySubjects",
          "secondaryTranscriptUrl",
          "secondaryTranscriptName",
          "secondaryTranscriptMime",
          "graduationDegree",
          "graduationInstitution",
          "graduationYear",
          "graduationOverallScore",
          "graduationSubjects",
          "graduationTranscriptUrl",
          "graduationTranscriptName",
          "graduationTranscriptMime",
          "university",
        ].includes(k) &&
        Boolean(v) &&
        !isUrlLike(v) &&
        !/url$/i.test(k),
    );

    const secKey = `${s.id}-SEC`;
    const gradKey = `${s.id}-GRAD`;
    const secExpanded = Boolean(expandedSubjects[secKey]);
    const gradExpanded = Boolean(expandedSubjects[gradKey]);

    return (
      <>
        {/* Secondary Education Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
              Secondary Education
            </p>
            {edu.secondaryTranscriptUrl && (
              <button
                type="button"
                onClick={() =>
                  setViewingDoc({
                    title: `${s.fullName} — Secondary Education Transcript`,
                    fileName:
                      edu.secondaryTranscriptName ||
                      (typeof s.meritCredentials?.secondaryTranscript === "string"
                        ? s.meritCredentials.secondaryTranscript
                        : undefined) ||
                      "Secondary Transcript",
                    mimeType: edu.secondaryTranscriptMime,
                    url: edu.secondaryTranscriptUrl,
                  })
                }
                className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
              >
                View Document
              </button>
            )}
          </div>

          {!hasSecondary && legacyExtraEntries.length === 0 ? (
            <p className="mt-2 text-slate-400">Not provided</p>
          ) : (
            <div className="mt-2 space-y-2.5">
              <dl className="space-y-1.5">
                {edu.secondarySchool && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Institution</dt>
                    <dd className="text-right font-semibold text-slate-800">
                      {edu.secondarySchool}
                    </dd>
                  </div>
                )}
                {(edu.secondaryPassingYear ||
                  (!edu.university && edu.graduationYear)) && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Passing Year</dt>
                    <dd className="font-semibold text-slate-800">
                      {edu.secondaryPassingYear || edu.graduationYear}
                    </dd>
                  </div>
                )}
                {edu.secondaryOverallScore && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Overall Score</dt>
                    <dd className="font-semibold text-slate-800">
                      {edu.secondaryOverallScore}
                    </dd>
                  </div>
                )}
                {!edu.university &&
                  legacyExtraEntries.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <dt className="capitalize text-slate-500">{k}</dt>
                      <dd className="font-semibold text-slate-800">{v}</dd>
                    </div>
                  ))}
              </dl>

              {secSubjects.length > 0 && (
                <div className="border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => toggleSubjects(secKey)}
                    className="flex w-full items-center justify-between text-left text-[11px] font-semibold text-slate-600 hover:text-[#0B1F3A]"
                  >
                    <span>Subjects Studied ({secSubjects.length})</span>
                    <span>{secExpanded ? "▲ Hide" : "▼ Show"}</span>
                  </button>
                  {secExpanded && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {secSubjects.map((subj) => (
                        <span
                          key={subj}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {subj}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Graduation Education Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              Graduation Education
            </p>
            {edu.graduationTranscriptUrl && (
              <button
                type="button"
                onClick={() =>
                  setViewingDoc({
                    title: `${s.fullName} — Graduation Transcript`,
                    fileName:
                      edu.graduationTranscriptName ||
                      (typeof s.meritCredentials?.graduationTranscript === "string"
                        ? s.meritCredentials.graduationTranscript
                        : undefined) ||
                      "Graduation Transcript",
                    mimeType: edu.graduationTranscriptMime,
                    url: edu.graduationTranscriptUrl,
                  })
                }
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                View Document
              </button>
            )}
          </div>

          {!hasGraduation ? (
            <p className="mt-2 text-slate-400">Not provided</p>
          ) : (
            <div className="mt-2 space-y-2.5">
              <dl className="space-y-1.5">
                {edu.graduationDegree && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Degree</dt>
                    <dd className="text-right font-semibold text-slate-800">
                      {edu.graduationDegree}
                    </dd>
                  </div>
                )}
                {(edu.graduationInstitution || edu.university) && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Institution</dt>
                    <dd className="text-right font-semibold text-slate-800">
                      {edu.graduationInstitution || edu.university}
                    </dd>
                  </div>
                )}
                {edu.graduationYear && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Graduation Year</dt>
                    <dd className="font-semibold text-slate-800">
                      {edu.graduationYear}
                    </dd>
                  </div>
                )}
                {edu.graduationOverallScore && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Overall Score</dt>
                    <dd className="font-semibold text-slate-800">
                      {edu.graduationOverallScore}
                    </dd>
                  </div>
                )}
                {Boolean(edu.university) &&
                  legacyExtraEntries.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <dt className="capitalize text-slate-500">{k}</dt>
                      <dd className="font-semibold text-slate-800">{v}</dd>
                    </div>
                  ))}
              </dl>

              {gradSubjects.length > 0 && (
                <div className="border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => toggleSubjects(gradKey)}
                    className="flex w-full items-center justify-between text-left text-[11px] font-semibold text-slate-600 hover:text-[#0B1F3A]"
                  >
                    <span>Subjects Studied ({gradSubjects.length})</span>
                    <span>{gradExpanded ? "▲ Hide" : "▼ Show"}</span>
                  </button>
                  {gradExpanded && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {gradSubjects.map((subj) => (
                        <span
                          key={subj}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {subj}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </>
    );
  }

  function renderMeritCard(s: StudentRecord) {
    const merit = s.meritCredentials || {};
    const entries = Object.entries(merit).filter(
      ([k, v]) =>
        typeof v === "string" &&
        Boolean(v) &&
        !isUrlLike(v) &&
        !/url$/i.test(k),
    ) as [string, string][];

    const certifications = Array.isArray(merit.certifications)
      ? (merit.certifications as StudentCertificationRecord[])
      : [];
    const extracurriculars = Array.isArray(merit.extracurriculars)
      ? (merit.extracurriculars as StudentExtracurricularRecord[])
      : [];

    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs space-y-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Merit Credentials
          </p>
          {entries.length === 0 && certifications.length === 0 ? (
            <p className="mt-2 text-slate-400">No merit credentials recorded.</p>
          ) : (
            <dl className="mt-2 space-y-1.5">
              {entries.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="capitalize text-slate-500">
                    {k.replace(/([A-Z])/g, " $1").trim()}
                  </dt>
                  <dd className="text-right font-semibold text-slate-800">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {certifications.length > 0 && (
          <div className="border-t border-slate-100 pt-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Certifications ({certifications.length})
            </p>
            <div className="mt-1.5 space-y-1.5">
              {certifications.map((cert) => (
                <div
                  key={cert.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#0B1F3A]">
                      {cert.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {cert.issuer}
                      {cert.year ? ` · ${cert.year}` : ""}
                    </p>
                  </div>
                  {cert.document?.url && (
                    <button
                      type="button"
                      onClick={() =>
                        setViewingDoc({
                          title: `${s.fullName} — Certificate: ${cert.title}`,
                          fileName: cert.document?.name || cert.title,
                          mimeType: cert.document?.mimeType,
                          url: cert.document!.url,
                        })
                      }
                      className="shrink-0 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800 hover:bg-blue-100"
                    >
                      View Certificate
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {extracurriculars.length > 0 && (
          <div className="border-t border-slate-100 pt-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Extracurricular Activities ({extracurriculars.length})
            </p>
            <div className="mt-1.5 space-y-1">
              {extracurriculars.map((ext) => (
                <div
                  key={ext.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5"
                >
                  <span className="font-semibold text-slate-800">
                    {ext.activity}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {[ext.roleOrAchievement, ext.year]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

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
        const msg = data.error || "Failed to approve student.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setExpandedPendingId(null);
      setSuccessMsg("Student application approved and moved to Verified Students.");
      showSnackbar("Student validated and approved.");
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
        const msg = data.error || "Failed to refer student.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setSelectedInstIdsByStudent((prev) => ({ ...prev, [studentId]: [] }));
      setSuccessMsg("Student referred to selected institute(s).");
      showSnackbar("Student referred to selected institute(s).");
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
                        {renderPersonalCard(s)}
                        {renderMeritCard(s)}
                        {renderEducationCards(s)}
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
                          {s.email} ·{" "}
                          {s.appliedPreferences?.mappings?.length
                            ? `${s.appliedPreferences.mappings.length} applied mapping${
                                s.appliedPreferences.mappings.length === 1
                                  ? ""
                                  : "s"
                              } (${Array.from(
                                new Set(
                                  s.appliedPreferences.mappings.map(
                                    (m) => m.courseCode,
                                  ),
                                ),
                              ).join(", ")})`
                            : s.appliedPreferences?.courses?.length
                              ? s.appliedPreferences.courses
                                  .map((c) => c.title)
                                  .join(", ")
                              : s.appliedPreferences?.institutes?.length ||
                                  s.appliedPreferences?.scholarships?.length
                                ? `${s.appliedPreferences.institutes.length} institute(s) · ${s.appliedPreferences.scholarships.length} scholarship(s)`
                                : "No preferences selected yet"}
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
                          {renderPersonalCard(s)}
                          {renderMeritCard(s)}
                          {renderEducationCards(s)}
                        </div>

                        {/* Applied Preferences (Complete Institute + Course + Scholarship Mappings) */}
                        {(() => {
                          const prefs = s.appliedPreferences;
                          const appliedMappings = prefs?.mappings ?? [];
                          const appliedInsts = prefs?.institutes ?? [];
                          const appliedCourses = prefs?.courses ?? [];
                          const appliedScholarships = prefs?.scholarships ?? [];
                          const hasAppliedPrefs =
                            appliedMappings.length > 0 ||
                            appliedInsts.length > 0 ||
                            appliedCourses.length > 0 ||
                            appliedScholarships.length > 0;

                          return (
                            <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                                  Applied Preferences (Institute · Course ·
                                  Scholarship)
                                </p>
                                {hasAppliedPrefs && prefs?.appliedAt && (
                                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                                    Applied on{" "}
                                    {new Date(
                                      prefs.appliedAt,
                                    ).toLocaleDateString()}
                                  </span>
                                )}
                              </div>

                              {!hasAppliedPrefs ? (
                                <p className="mt-2 text-slate-400">
                                  No preferences selected yet.
                                </p>
                              ) : appliedMappings.length > 0 ? (
                                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                                  {appliedMappings.map((m) => (
                                    <div
                                      key={m.key}
                                      className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                                    >
                                      <p className="font-bold text-[#0B1F3A]">
                                        {m.instituteName}{" "}
                                        <span className="font-mono text-[10px] font-normal text-slate-500">
                                          ({m.instituteCode})
                                        </span>
                                      </p>
                                      <p className="mt-1 font-semibold text-blue-800">
                                        {m.courseTitle}{" "}
                                        <span className="font-mono text-[10px] text-slate-500">
                                          ({m.courseCode})
                                        </span>
                                      </p>
                                      <span className="mt-1.5 inline-block rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                        {m.scholarshipTitle
                                          ? `${m.scholarshipTitle} (${m.scholarshipPercentage}%)`
                                          : "Merit Seat (No Scholarship)"}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="mt-3 grid gap-3 md:grid-cols-3">
                                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      Courses ({appliedCourses.length})
                                    </p>
                                    {appliedCourses.length === 0 ? (
                                      <p className="mt-1 text-slate-400">
                                        None selected
                                      </p>
                                    ) : (
                                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {appliedCourses.map((c) => (
                                          <span
                                            key={c.key}
                                            className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-900"
                                          >
                                            {c.title} ({c.code})
                                            {c.instituteCode
                                              ? ` · ${c.instituteCode}`
                                              : ""}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      Institutes ({appliedInsts.length})
                                    </p>
                                    {appliedInsts.length === 0 ? (
                                      <p className="mt-1 text-slate-400">
                                        None selected
                                      </p>
                                    ) : (
                                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {appliedInsts.map((inst) => (
                                          <span
                                            key={inst.id}
                                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800"
                                          >
                                            {inst.name} ({inst.instituteCode})
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      Scholarships ({appliedScholarships.length})
                                    </p>
                                    {appliedScholarships.length === 0 ? (
                                      <p className="mt-1 text-slate-400">
                                        None selected
                                      </p>
                                    ) : (
                                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {appliedScholarships.map((sch) => (
                                          <span
                                            key={sch.id}
                                            className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                                          >
                                            {sch.title} ({sch.percentage}%)
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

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
      {/* In-Portal Document Viewer Modal */}
      <PortalDocumentModal
        doc={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />
    </div>
  );
}
