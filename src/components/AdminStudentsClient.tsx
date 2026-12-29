"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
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
  type DataListStatusTone,
} from "./DataList";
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
  courseId?: number | null;
  courseCode?: string | null;
  courseTitle?: string | null;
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

interface InterestedCourseItem {
  masterCourseId: number;
  code: string;
  title: string;
}

interface AppliedPreferencesData {
  mappings?: AppliedMappingItem[];
  institutes: AppliedInstituteItem[];
  courses: AppliedCourseItem[];
  scholarships: AppliedScholarshipItem[];
  interestedCourses?: InterestedCourseItem[];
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
  userId?: number;
  isSignedUpOnly?: boolean;
  applicantId: string;
  fullName: string;
  email: string;
  isValidated: boolean;
  reviewRequired?: boolean;
  reviewComment?: string | null;
  reviewMarkedAt?: string | null;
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
    | "SIGNED_UP"
    | "PENDING"
    | "VERIFIED"
    | "REFERRED"
    | "OFFERED"
    | "ACCEPTED";
}

import { isUrlLike, splitSubjectList } from "@/lib/student-display";

interface ValidatedInstitute {
  id: number;
  instituteCode: string;
  name: string;
  offeredMasterCourseIds?: number[];
  offeredCourses?: {
    id: number;
    courseId: string;
    title: string;
    masterCourseId: number | null;
  }[];
}

interface ScholarshipOption {
  id: number;
  title: string;
  percentage: number;
  eligibleMasterCourseIds?: number[];
  eligibleInstituteIds?: number[];
}

const STATUS_BADGE: Record<
  StudentRecord["applicationStatus"],
  { label: string; style: string }
> = {
  SIGNED_UP: {
    label: "Signed-up",
    style: "bg-sky-50 text-sky-800 border-sky-200",
  },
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
    style: "bg-brand text-amber-300 border-brand",
  },
};

export function AdminStudentsClient({
  canManage = true,
  onActivity,
  subTab: controlledSubTab,
  onSubTabChange,
}: {
  canManage?: boolean;
  onActivity?: () => Promise<void>;
  subTab?: "APPLICATIONS" | "VERIFIED";
  onSubTabChange?: (tab: "APPLICATIONS" | "VERIFIED") => void;
}) {
  const [loading, setLoading] = useState(true);
  const [localSubTab, setLocalSubTab] = useState<"APPLICATIONS" | "VERIFIED">(
    "APPLICATIONS",
  );
  const subTab = controlledSubTab ?? localSubTab;
  const setSubTab = (tab: "APPLICATIONS" | "VERIFIED") => {
    setLocalSubTab(tab);
    onSubTabChange?.(tab);
  };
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
  const [selectedCourseByStudentInst, setSelectedCourseByStudentInst] =
    useState<Record<number, Record<number, number>>>({});
  const [referErrorByStudent, setReferErrorByStudent] = useState<
    Record<number, string>
  >({});
  const [selectedScholarshipByStudent, setSelectedScholarshipByStudent] =
    useState<Record<number, number>>({});
  const [showAllForStudent, setShowAllForStudent] = useState<
    Record<number, boolean>
  >({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notifyingUserId, setNotifyingUserId] = useState<number | null>(null);
  const [pendingDuplicateRefer, setPendingDuplicateRefer] = useState<{
    studentId: number;
    studentName: string;
    applicantId: string;
    instituteIds: number[];
    scholarshipId: number | null;
    courseByInstitute: Record<string, number>;
    duplicates: {
      instituteName: string;
      instituteCode: string;
      courseTitle: string;
      scholarshipLabel: string;
      previousStatus: string;
    }[];
  } | null>(null);
  const [reReferNote, setReReferNote] = useState("");
  const [reviewTarget, setReviewTarget] = useState<StudentRecord | null>(null);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [expandedSubjects, setExpandedSubjects] = useState<
    Record<string, boolean>
  >({});
  const [viewingDoc, setViewingDoc] = useState<PortalDocumentItem | null>(null);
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

  const [appsBadgeCount, setAppsBadgeCount] = useState(0);
  const [verifiedBadgeCount, setVerifiedBadgeCount] = useState(0);
  const [fetchingPage, setFetchingPage] = useState(false);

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
        <p className="text-xs font-bold text-brand">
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
            <p className="text-xs font-bold text-blue-700">
              Secondary Education
            </p>
            {edu.secondaryTranscriptUrl && (
              <button
                type="button"
                onClick={() =>
                  setViewingDoc({
                    title: `${s.fullName} — Secondary Education Transcript`,
                    ownerType: "STUDENT",
                    ownerLabel: `${s.fullName} (${s.applicantId})`,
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
                className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100"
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
                    className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-600 hover:text-brand"
                  >
                    <span>Subjects Studied ({secSubjects.length})</span>
                    <span>{secExpanded ? "▲ Hide" : "▼ Show"}</span>
                  </button>
                  {secExpanded && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {secSubjects.map((subj) => (
                        <span
                          key={subj}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700"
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
            <p className="text-xs font-bold text-indigo-700">
              Graduation Education
            </p>
            {edu.graduationTranscriptUrl && (
              <button
                type="button"
                onClick={() =>
                  setViewingDoc({
                    title: `${s.fullName} — Graduation Transcript`,
                    ownerType: "STUDENT",
                    ownerLabel: `${s.fullName} (${s.applicantId})`,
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
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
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
                    className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-600 hover:text-brand"
                  >
                    <span>Subjects Studied ({gradSubjects.length})</span>
                    <span>{gradExpanded ? "▲ Hide" : "▼ Show"}</span>
                  </button>
                  {gradExpanded && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {gradSubjects.map((subj) => (
                        <span
                          key={subj}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700"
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
          <p className="text-xs font-bold text-amber-700">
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
            <p className="text-xs font-bold text-slate-500">
              Certifications ({certifications.length})
            </p>
            <div className="mt-1.5 space-y-1.5">
              {certifications.map((cert) => (
                <div
                  key={cert.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-brand">
                      {cert.title}
                    </p>
                    <p className="text-xs text-slate-500">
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
                          ownerType: "STUDENT",
                          ownerLabel: `${s.fullName} (${s.applicantId})`,
                          fileName: cert.document?.name || cert.title,
                          mimeType: cert.document?.mimeType,
                          url: cert.document!.url,
                        })
                      }
                      className="shrink-0 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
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
            <p className="text-xs font-bold text-slate-500">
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
                  <span className="text-xs text-slate-500">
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
      const res = await fetch(`/api/a2a/students?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPending(data.students || []);
        if (data.pagination) setPendingPagination(data.pagination);
        if (data.counts) {
          setAppsBadgeCount(data.counts.applications ?? 0);
          setVerifiedBadgeCount(data.counts.verified ?? 0);
        }
        setInstitutes(data.validatedInstitutes || []);
        setScholarships(data.scholarships || []);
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
      const res = await fetch(`/api/a2a/students?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setValidated(data.students || []);
        if (data.pagination) setValidatedPagination(data.pagination);
        if (data.counts) {
          setAppsBadgeCount(data.counts.applications ?? 0);
          setVerifiedBadgeCount(data.counts.verified ?? 0);
        }
        setInstitutes(data.validatedInstitutes || []);
        setScholarships(data.scholarships || []);
      }
    } finally {
      setFetchingPage(false);
      setLoading(false);
    }
  }, [validatedPage, validatedPageSize, debouncedValidatedSearch]);

  const loadStudents = useCallback(async () => {
    await Promise.all([fetchPending(), fetchValidated()]);
  }, [fetchPending, fetchValidated]);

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

  async function handleNotifySignup(student: StudentRecord) {
    if (!student.userId) return;
    setError(null);
    setSuccessMsg(null);
    setNotifyingUserId(student.userId);
    try {
      const res = await fetch("/api/a2a/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "NOTIFY_SIGNUP",
          userId: student.userId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        const msg = data.error || "Unable to send reminder email.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = data.message || `Reminder email sent to ${student.email}.`;
      setSuccessMsg(msg);
      showSnackbar(msg);
      if (onActivity) void onActivity();
    } catch {
      const msg = "Network error while sending reminder email.";
      setError(msg);
      showSnackbar(msg, "error");
    } finally {
      setNotifyingUserId(null);
    }
  }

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

  async function handleMarkReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTarget) return;
    const trimmed = reviewComment.trim();
    if (trimmed.length < 3) {
      setError("Please enter a comment explaining what needs to be re-submitted.");
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setSubmittingReview(true);
    try {
      const res = await fetch("/api/a2a/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_REVIEW",
          studentId: reviewTarget.id,
          comment: trimmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Failed to mark student for review.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setReviewTarget(null);
      setReviewComment("");
      setSuccessMsg(
        "Student marked for review. They will be asked to re-submit with your comment.",
      );
      showSnackbar("Student marked as review for re-application.");
      await loadStudents();
      if (onActivity) await onActivity();
    } finally {
      setSubmittingReview(false);
    }
  }

  function toggleInstSelection(
    studentId: number,
    instituteId: number,
    availableCourses: { id: number }[] = [],
  ) {
    setReferErrorByStudent((prev) => {
      if (!prev[studentId]) return prev;
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
    setSelectedInstIdsByStudent((prev) => {
      const current = prev[studentId] ?? [];
      const isRemoving = current.includes(instituteId);
      const next = isRemoving
        ? current.filter((id) => id !== instituteId)
        : [...current, instituteId];

      setSelectedCourseByStudentInst((coursePrev) => {
        const studentMap = { ...(coursePrev[studentId] ?? {}) };
        if (isRemoving) {
          delete studentMap[instituteId];
        } else if (availableCourses.length === 1) {
          studentMap[instituteId] = availableCourses[0].id;
        } else {
          delete studentMap[instituteId];
        }
        return { ...coursePrev, [studentId]: studentMap };
      });

      return { ...prev, [studentId]: next };
    });
  }

  async function executeRefer(
    studentId: number,
    selectedIds: number[],
    scholarshipId: number | null,
    courseByInstitute: Record<string, number>,
    confirmDuplicateMapping: boolean,
    note?: string,
  ) {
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
          courseByInstitute,
          confirmDuplicateMapping,
          reReferNote: note?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (
        res.status === 409 &&
        data.requiresConfirmation &&
        Array.isArray(data.duplicateMappings)
      ) {
        const studentRecord =
          validated.find((item) => item.id === studentId) ??
          pending.find((item) => item.id === studentId);
        setReReferNote("");
        setPendingDuplicateRefer({
          studentId,
          studentName: studentRecord?.fullName || "This student",
          applicantId: studentRecord?.applicantId || "",
          instituteIds: selectedIds,
          scholarshipId,
          courseByInstitute,
          duplicates: data.duplicateMappings.map(
            (d: {
              instituteName: string;
              instituteCode: string;
              courseTitle: string;
              scholarshipTitle: string | null;
              scholarshipPercentage: number | null;
              previousStatus: string;
            }) => ({
              instituteName: d.instituteName,
              instituteCode: d.instituteCode,
              courseTitle: d.courseTitle,
              scholarshipLabel: d.scholarshipTitle
                ? `${d.scholarshipTitle}${d.scholarshipPercentage != null ? ` (${d.scholarshipPercentage}%)` : ""}`
                : "No scholarship / Merit Seat Only",
              previousStatus: d.previousStatus,
            }),
          ),
        });
        return;
      }
      if (!res.ok) {
        const msg = data.error || "Failed to refer student.";
        setReferErrorByStudent((prev) => ({ ...prev, [studentId]: msg }));
        showSnackbar(msg, "error");
        return;
      }
      setPendingDuplicateRefer(null);
      setReReferNote("");
      setSelectedInstIdsByStudent((prev) => ({ ...prev, [studentId]: [] }));
      setSelectedCourseByStudentInst((prev) => ({ ...prev, [studentId]: {} }));
      setSuccessMsg("Student referred to selected institute(s).");
      showSnackbar("Student referred to selected institute(s).");
      await loadStudents();
      if (onActivity) await onActivity();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRefer(studentId: number) {
    setError(null);
    setSuccessMsg(null);
    setReferErrorByStudent((prev) => {
      if (!prev[studentId]) return prev;
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
    const selectedIds = selectedInstIdsByStudent[studentId] ?? [];
    if (selectedIds.length === 0) {
      setReferErrorByStudent((prev) => ({
        ...prev,
        [studentId]: "Please select at least one validated institute to refer.",
      }));
      return;
    }

    const courseSelections = selectedCourseByStudentInst[studentId] ?? {};
    const courseByInstitute: Record<string, number> = {};
    for (const instId of selectedIds) {
      const inst = institutes.find((i) => i.id === instId);
      const instOffered = inst?.offeredCourses ?? [];
      const picked =
        courseSelections[instId] ||
        (instOffered.length === 1 ? instOffered[0].id : 0);
      if (instOffered.length > 0 && !picked) {
        setReferErrorByStudent((prev) => ({
          ...prev,
          [studentId]: `Please select the course to refer this student with for ${inst?.name || "the selected institute"}.`,
        }));
        return;
      }
      if (picked > 0) {
        courseByInstitute[String(instId)] = picked;
      }
    }

    const scholarshipId = selectedScholarshipByStudent[studentId] || null;
    const studentRecord =
      validated.find((item) => item.id === studentId) ??
      pending.find((item) => item.id === studentId);
    const chosenScholarship = scholarshipId
      ? scholarships.find((sch) => sch.id === scholarshipId)
      : null;

    if (studentRecord?.referrals?.length) {
      const duplicates = selectedIds
        .map((instId) => {
          const pickedCourseId = courseByInstitute[String(instId)] ?? null;
          const existing = studentRecord.referrals.find(
            (ref) =>
              ref.instituteId === instId &&
              (ref.courseId ?? null) === (pickedCourseId ?? null) &&
              (ref.scholarshipId ?? null) === (scholarshipId ?? null),
          );
          if (!existing) return null;
          const inst = institutes.find((i) => i.id === instId);
          const courseObj = pickedCourseId
            ? inst?.offeredCourses?.find((c) => c.id === pickedCourseId)
            : null;
          return {
            instituteName: inst?.name || existing.instituteName,
            instituteCode: inst?.instituteCode || existing.instituteCode,
            courseTitle:
              courseObj?.title ||
              existing.courseTitle ||
              "General / Unspecified Course",
            scholarshipLabel: chosenScholarship
              ? `${chosenScholarship.title} (${chosenScholarship.percentage}%)`
              : "No scholarship / Merit Seat Only",
            previousStatus: existing.status,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (duplicates.length > 0) {
        setReReferNote("");
        setPendingDuplicateRefer({
          studentId,
          studentName: studentRecord.fullName,
          applicantId: studentRecord.applicantId,
          instituteIds: selectedIds,
          scholarshipId,
          courseByInstitute,
          duplicates,
        });
        return;
      }
    }

    await executeRefer(
      studentId,
      selectedIds,
      scholarshipId,
      courseByInstitute,
      false,
    );
  }

  if (loading) {
    return (
      <div className="ui-section p-8 text-sm text-slate-500">
        Loading students...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 ui-section p-5">
        <div>
          <h2 className="text-base font-bold text-brand">
            Manage Students
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Review student applications for verification and refer verified
            students to institutes with scholarships.
          </p>
        </div>

        <div className="ui-tabs inline-flex flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab("APPLICATIONS")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "APPLICATIONS"
                ? "bg-brand text-white"
                : "text-slate-600 hover:text-brand"
            }`}
          >
            Applications ({appsBadgeCount})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("VERIFIED")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === "VERIFIED"
                ? "bg-brand text-white dark:bg-blue-600"
                : "text-slate-600 hover:text-brand dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Verified Students ({verifiedBadgeCount})
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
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
        <DataListShell>
          <div className="ui-head mb-4 flex flex-wrap items-center gap-3">
            <div>
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Student Applications ({pendingPagination.total})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Inspect personal information and merit credentials before
                approving the applicant.
              </p>
            </div>
            <div className="ui-actions">
              <DataListSearchInput
                value={pendingSearch}
                onChange={(next) => {
                  setPendingSearch(next);
                  setPendingPage(1);
                }}
                placeholder="Search applicants by name, ID, email..."
              />
              <DataListStatusBadge tone="warning" label="Pending Approval" />
            </div>
          </div>

          <DataListContainer minWidthClass="min-w-[860px]">
            <DataListHeader columnsClass="grid-cols-[minmax(180px,1.8fr)_minmax(150px,1.3fr)_minmax(120px,1fr)_135px_300px]">
              <DataListHeaderCell label="Applicant" sortable />
              <DataListHeaderCell label="Academic Record" sortable />
              <DataListHeaderCell label="Merit & Nationality" sortable />
              <DataListHeaderCell label="Status" sortable />
              <DataListHeaderCell label="Actions" alignRight />
            </DataListHeader>

            {pending.length === 0 ? (
              <DataListEmpty
                message={
                  !debouncedPendingSearch.trim()
                    ? "All student applications have been approved."
                    : "No student applications match your search."
                }
              />
            ) : (
              <DataListBody>
                {pending.map((s) => {
                  if (s.isSignedUpOnly) {
                    const isSending = notifyingUserId === s.userId;
                    return (
                      <DataListRow
                        key={`signup-${s.userId ?? s.id}`}
                        columnsClass="grid-cols-[minmax(180px,1.8fr)_minmax(150px,1.3fr)_minmax(120px,1fr)_135px_300px]"
                      >
                        <DataListCell
                          primary={s.fullName}
                          secondary={`Signed up · ${s.email}`}
                        />
                        <DataListCell
                          primary="Not submitted yet"
                          secondary="Registration incomplete"
                        />
                        <DataListCell
                          primary="—"
                          secondary="Awaiting form submission"
                        />
                        <div>
                          <DataListStatusBadge
                            tone="info"
                            label="Signed-up"
                          />
                        </div>
                        <DataListActionsMenu
                          items={[
                            {
                              label: isSending ? "Sending..." : "Notify",
                              tone: "primary",
                              disabled: isSending,
                              hidden: !canManage,
                              onClick: () => void handleNotifySignup(s),
                            },
                          ]}
                        />
                      </DataListRow>
                    );
                  }

                  const isOpen = expandedPendingId === s.id;
                  const edu = (s.educationalInfo || {}) as Record<
                    string,
                    unknown
                  >;
                  const sec = (edu.secondarySchool || {}) as Record<
                    string,
                    string
                  >;
                  const merit = (s.meritCredentials || {}) as Record<
                    string,
                    unknown
                  >;
                  const personal = (s.personalInfo || {}) as Record<
                    string,
                    string
                  >;
                  const certsCount = Array.isArray(merit.certifications)
                    ? merit.certifications.length
                    : 0;

                  return (
                    <DataListRow
                      key={s.id}
                      columnsClass="grid-cols-[minmax(180px,1.8fr)_minmax(150px,1.3fr)_minmax(120px,1fr)_135px_300px]"
                      expandedContent={
                        isOpen ? (
                          <div className="space-y-4">
                            {s.reviewRequired && s.reviewComment && (
                              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                                <p className="font-bold text-amber-800">
                                  Active Review Comment (Re-application requested)
                                </p>
                                <p className="mt-1 whitespace-pre-line">
                                  {s.reviewComment}
                                </p>
                              </div>
                            )}
                            <div className="grid gap-4 md:grid-cols-2">
                              {renderPersonalCard(s)}
                              {renderMeritCard(s)}
                              {renderEducationCards(s)}
                            </div>
                          </div>
                        ) : undefined
                      }
                    >
                      <DataListCell
                        primary={s.fullName}
                        secondary={`${s.applicantId} · ${s.email}`}
                      />
                      <DataListCell
                        primary={
                          sec.overallScore ||
                          (merit.gpa as string) ||
                          "Score submitted"
                        }
                        secondary={
                          sec.institutionName ||
                          s.coursePreference ||
                          "Secondary School"
                        }
                      />
                      <DataListCell
                        primary={personal.nationality || "International"}
                        secondary={
                          certsCount > 0
                            ? `${certsCount} certificate${certsCount > 1 ? "s" : ""}`
                            : "Transcript attached"
                        }
                      />
                      <div>
                        <DataListStatusBadge
                          tone={s.reviewRequired ? "danger" : "warning"}
                          label={s.reviewRequired ? "Under Review" : "Pending"}
                        />
                      </div>
                      <DataListActionsMenu
                        items={[
                          {
                            label: isOpen ? "Hide Details" : "Inspect",
                            onClick: () =>
                              setExpandedPendingId(isOpen ? null : s.id),
                          },
                          {
                            label: "Mark as Review",
                            tone: "warning",
                            disabled: busyId === s.id,
                            hidden: !canManage,
                            onClick: () => {
                              setError(null);
                              setReviewTarget(s);
                              setReviewComment(s.reviewComment || "");
                            },
                          },
                          {
                            label: busyId === s.id ? "Approving..." : "Approve",
                            tone: "primary",
                            disabled: busyId === s.id,
                            hidden: !canManage,
                            onClick: () => handleValidate(s.id),
                          },
                        ]}
                      />
                    </DataListRow>
                  );
                })}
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

      {/* SUBSECTION 2: VERIFIED STUDENTS (Full Profile, Status & Institute+Scholarship Referral) */}
      {subTab === "VERIFIED" && (
        <DataListShell>
          <div className="ui-head mb-4 flex flex-wrap items-center gap-3">
            <div>
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Verified Students ({validatedPagination.total})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Inspect full student profiles, track referral/offer status
                (Verified → Referred → Offered → Accepted), and refer to
                institutes with scholarships.
              </p>
            </div>
            <div className="ui-actions">
              <DataListSearchInput
                value={validatedSearch}
                onChange={(next) => {
                  setValidatedSearch(next);
                  setValidatedPage(1);
                }}
                placeholder="Search students, IDs, courses, institutes..."
              />
              <DataListStatusBadge
                tone="success"
                label="Verified & Referral Desk"
              />
            </div>
          </div>

          <DataListContainer minWidthClass="min-w-[800px]">
            <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(190px,1.8fr)_minmax(120px,1fr)_130px_165px]">
              <DataListHeaderCell label="Student" sortable />
              <DataListHeaderCell label="Applied Preferences" sortable />
              <DataListHeaderCell label="Referrals" sortable />
              <DataListHeaderCell label="Status" sortable />
              <DataListHeaderCell label="Actions" alignRight />
            </DataListHeader>

            {validated.length === 0 ? (
              <DataListEmpty
                message={
                  !debouncedValidatedSearch.trim()
                    ? "No verified students yet."
                    : "No verified students match your search."
                }
              />
            ) : (
              <DataListBody>
                {validated.map((s) => {
                  const isOpen = expandedValidatedId === s.id;
                  const badge = STATUS_BADGE[s.applicationStatus];
                  const statusTone: DataListStatusTone =
                    s.applicationStatus === "ACCEPTED"
                      ? "success"
                      : s.applicationStatus === "OFFERED"
                        ? "info"
                        : s.applicationStatus === "REFERRED"
                          ? "warning"
                          : "success";
                  const selectedInsts = selectedInstIdsByStudent[s.id] ?? [];
                  const selectedSchId =
                    selectedScholarshipByStudent[s.id] ?? 0;
                  const mappingSummary = s.appliedPreferences?.mappings?.length
                    ? `${s.appliedPreferences.mappings.length} mapping${
                        s.appliedPreferences.mappings.length === 1 ? "" : "s"
                      }`
                    : s.appliedPreferences?.courses?.length
                      ? `${s.appliedPreferences.courses.length} course(s)`
                      : "No preferences";
                  const mappingSub = s.appliedPreferences?.mappings?.length
                    ? Array.from(
                        new Set(
                          s.appliedPreferences.mappings.map(
                            (m) => m.courseCode,
                          ),
                        ),
                      ).join(", ")
                    : s.appliedPreferences?.institutes?.length
                      ? `${s.appliedPreferences.institutes.length} institute(s)`
                      : "Awaiting student selection";

                  return (
                    <DataListRow
                      key={s.id}
                      columnsClass="grid-cols-[minmax(190px,2fr)_minmax(190px,1.8fr)_minmax(120px,1fr)_130px_165px]"
                      expandedContent={
                        isOpen ? (
                          <div className="space-y-5">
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
                              const appliedScholarships =
                                prefs?.scholarships ?? [];
                              const hasAppliedPrefs =
                                appliedMappings.length > 0 ||
                                appliedInsts.length > 0 ||
                                appliedCourses.length > 0 ||
                                appliedScholarships.length > 0;

                              return (
                                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700 dark:bg-slate-900">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                                      Applied Preferences (Institute · Course ·
                                      Scholarship)
                                    </p>
                                    {hasAppliedPrefs && prefs?.appliedAt && (
                                      <DataListStatusBadge
                                        tone="success"
                                        label={`Applied ${new Date(prefs.appliedAt).toLocaleDateString()}`}
                                      />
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
                                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50"
                                        >
                                          <p className="font-bold text-brand dark:text-slate-100">
                                            {m.instituteName}{" "}
                                            <span className="font-mono text-xs font-normal text-slate-500">
                                              ({m.instituteCode})
                                            </span>
                                          </p>
                                          <p className="mt-1 font-semibold text-blue-800 dark:text-blue-300">
                                            {m.courseTitle}{" "}
                                            <span className="font-mono text-xs text-slate-500">
                                              ({m.courseCode})
                                            </span>
                                          </p>
                                          <span className="mt-1.5 inline-block rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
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
                                        <p className="text-xs font-bold text-slate-500">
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
                                                className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-900"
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
                                        <p className="text-xs font-bold text-slate-500">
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
                                                className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-800"
                                              >
                                                {inst.name} (
                                                {inst.instituteCode})
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>

                                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                                        <p className="text-xs font-bold text-slate-500">
                                          Scholarships (
                                          {appliedScholarships.length})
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
                                                className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900"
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
                              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700 dark:bg-slate-900">
                                <p className="mb-3 text-xs font-bold text-brand dark:text-slate-200">
                                  Institute Referrals &amp; Offer Tracking
                                </p>
                                <DataListBody>
                                  {s.referrals.map((ref) => (
                                    <div
                                      key={`${ref.id}-${ref.instituteId}`}
                                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                                    >
                                      <DataListCell
                                        primary={ref.instituteName}
                                        secondary={`${ref.instituteCode}${
                                          ref.courseTitle
                                            ? ` · Course: ${ref.courseTitle}`
                                            : ""
                                        }${
                                          ref.scholarshipTitle
                                            ? ` · ${ref.scholarshipTitle} (${ref.scholarshipPercentage}%)`
                                            : ""
                                        }`}
                                      />
                                      <DataListStatusBadge
                                        tone={
                                          ref.status === "ACCEPTED"
                                            ? "success"
                                            : ref.status === "OFFERED"
                                              ? "info"
                                              : ref.status === "DECLINED"
                                                ? "danger"
                                                : "warning"
                                        }
                                        label={ref.status}
                                      />
                                    </div>
                                  ))}
                                </DataListBody>
                              </div>
                            )}

                            {/* Multi-Institute + Scholarship Referral Controls */}
                            {canManage && (() => {
                              const interested =
                                s.appliedPreferences?.interestedCourses ?? [];
                              const interestedIds = new Set(
                                interested.map((c) => c.masterCourseId),
                              );
                              const showAll = Boolean(showAllForStudent[s.id]);
                              const hasInterestFilter =
                                interestedIds.size > 0 && !showAll;

                              const visibleInstitutes = hasInterestFilter
                                ? institutes.filter((inst) =>
                                    (inst.offeredMasterCourseIds ?? []).some(
                                      (cid) => interestedIds.has(cid),
                                    ),
                                  )
                                : institutes;

                              const visibleScholarships = hasInterestFilter
                                ? scholarships.filter((sch) => {
                                    const coursesList = Array.isArray(
                                      sch.eligibleMasterCourseIds,
                                    )
                                      ? sch.eligibleMasterCourseIds
                                      : [];
                                    const instList = Array.isArray(
                                      sch.eligibleInstituteIds,
                                    )
                                      ? sch.eligibleInstituteIds
                                      : [];
                                    const matchesCourse =
                                      coursesList.length === 0 ||
                                      coursesList.some((cid) =>
                                        interestedIds.has(cid),
                                      );
                                    const matchesInst =
                                      selectedInsts.length === 0 ||
                                      instList.length === 0 ||
                                      selectedInsts.some((iid) =>
                                        instList.includes(iid),
                                      );
                                    return matchesCourse && matchesInst;
                                  })
                                : scholarships;

                              return (
                                <div className="space-y-3 rounded-xl border border-blue-200 bg-white p-4 dark:border-blue-800/60 dark:bg-slate-900">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-bold text-brand dark:text-slate-200">
                                      Refer Student to Validated Institute(s) with
                                      Scholarship
                                    </p>
                                    {interested.length > 0 && (
                                      <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                                        <input
                                          type="checkbox"
                                          checked={showAll}
                                          onChange={(e) =>
                                            setShowAllForStudent((prev) => ({
                                              ...prev,
                                              [s.id]: e.target.checked,
                                            }))
                                          }
                                          className="accent-brand"
                                        />
                                        Show all institutes &amp; courses
                                      </label>
                                    )}
                                  </div>

                                  {interested.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-bold text-slate-500">
                                        Student Interested Courses:
                                      </span>
                                      {interested.map((c) => (
                                        <span
                                          key={`int-${c.masterCourseId}`}
                                          className="rounded-sm border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
                                        >
                                          {c.title}
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  <div className="grid gap-4 md:grid-cols-2">
                                    <div>
                                      <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                        {hasInterestFilter
                                          ? `Matching Institutes (${visibleInstitutes.length})`
                                          : `Select Validated Institutes (${visibleInstitutes.length})`}
                                      </label>
                                      <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-700">
                                        {visibleInstitutes.length === 0 ? (
                                          <p className="text-slate-400">
                                            {hasInterestFilter
                                              ? "No validated institutes offer these interested courses yet. Toggle 'Show all institutes & courses' above to view all."
                                              : "No validated institutes available."}
                                          </p>
                                        ) : (
                                          visibleInstitutes.map((inst) => {
                                            const allInstCourses =
                                              inst.offeredCourses ?? [];
                                            const matchingCourses =
                                              hasInterestFilter
                                                ? allInstCourses.filter(
                                                    (c) =>
                                                      c.masterCourseId !==
                                                        null &&
                                                      interestedIds.has(
                                                        c.masterCourseId,
                                                      ),
                                                  )
                                                : allInstCourses;
                                            const courseOptions =
                                              matchingCourses.length > 0
                                                ? matchingCourses
                                                : allInstCourses;
                                            const isChecked =
                                              selectedInsts.includes(inst.id);
                                            const chosenCourseId =
                                              selectedCourseByStudentInst[s.id]?.[
                                                inst.id
                                              ] ?? 0;

                                            return (
                                              <div
                                                key={inst.id}
                                                className="space-y-1.5 rounded-lg border border-transparent p-1 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                                              >
                                                <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
                                                  <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() =>
                                                      toggleInstSelection(
                                                        s.id,
                                                        inst.id,
                                                        courseOptions,
                                                      )
                                                    }
                                                    className="accent-brand"
                                                  />
                                                  <span>
                                                    {inst.name}{" "}
                                                    <span className="font-mono text-xs text-slate-500">
                                                      ({inst.instituteCode})
                                                    </span>
                                                  </span>
                                                </label>
                                                {isChecked &&
                                                  courseOptions.length > 0 && (
                                                    <div className="pl-6">
                                                      <select aria-label="Course"
                                                        value={chosenCourseId}
                                                        onChange={(e) => {
                                                          const nextId = Number(
                                                            e.target.value,
                                                          );
                                                          setSelectedCourseByStudentInst(
                                                            (prev) => ({
                                                              ...prev,
                                                              [s.id]: {
                                                                ...(prev[
                                                                  s.id
                                                                ] ?? {}),
                                                                [inst.id]:
                                                                  nextId,
                                                              },
                                                            }),
                                                          );
                                                          setReferErrorByStudent(
                                                            (prev) => {
                                                              if (!prev[s.id]) {
                                                                return prev;
                                                              }
                                                              const next = {
                                                                ...prev,
                                                              };
                                                              delete next[s.id];
                                                              return next;
                                                            },
                                                          );
                                                        }}
                                                        className={`w-full rounded-md border bg-white px-2.5 py-1.5 text-xs focus:outline-none dark:bg-slate-800 ${
                                                          !chosenCourseId &&
                                                          referErrorByStudent[
                                                            s.id
                                                          ]
                                                            ? "border-red-500 ring-1 ring-red-500/30"
                                                            : "border-slate-300 focus:border-blue-600 dark:border-slate-600"
                                                        }`}
                                                      >
                                                        <option value={0}>
                                                          Select course for{" "}
                                                          {inst.name}...
                                                        </option>
                                                        {courseOptions.map(
                                                          (c) => (
                                                            <option
                                                              key={c.id}
                                                              value={c.id}
                                                            >
                                                              {c.title} (
                                                              {c.courseId})
                                                            </option>
                                                          ),
                                                        )}
                                                      </select>
                                                    </div>
                                                  )}
                                              </div>
                                            );
                                          })
                                        )}
                                      </div>
                                    </div>

                                    <div className="space-y-3">
                                      <div>
                                        <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                          Attach Scholarship Scheme
                                        </label>
                                        <select aria-label="Attach Scholarship Scheme"
                                          value={selectedSchId}
                                          onChange={(e) =>
                                            setSelectedScholarshipByStudent(
                                              (prev) => ({
                                                ...prev,
                                                [s.id]: Number(e.target.value),
                                              }),
                                            )
                                          }
                                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                                        >
                                          <option value={0}>
                                            No scholarship / Merit Seat Only
                                          </option>
                                          {visibleScholarships.map((sch) => (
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
                                        className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                                      >
                                        {busyId === s.id
                                          ? "Referring..."
                                          : `Refer to ${selectedInsts.length || 0} Institute(s)`}
                                      </button>

                                      {referErrorByStudent[s.id] && (
                                        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                          {referErrorByStudent[s.id]}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        ) : undefined
                      }
                    >
                      <DataListCell
                        primary={s.fullName}
                        secondary={`${s.applicantId} · ${s.email}`}
                      />
                      <DataListCell
                        primary={mappingSummary}
                        secondary={mappingSub}
                      />
                      <DataListCell
                        primary={`${s.referrals?.length || 0} Referral${(s.referrals?.length || 0) === 1 ? "" : "s"}`}
                        secondary={
                          s.referrals?.length
                            ? s.referrals
                                .slice(0, 2)
                                .map((r) => r.instituteCode)
                                .join(", ")
                            : "Not referred yet"
                        }
                      />
                      <div>
                        <DataListStatusBadge
                          tone={statusTone}
                          label={badge.label}
                        />
                      </div>
                      <DataListActionsMenu
                        items={[
                          {
                            label: isOpen ? "Hide Profile" : "Profile & Refer",
                            tone: "primary",
                            onClick: () =>
                              setExpandedValidatedId(isOpen ? null : s.id),
                          },
                        ]}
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
      {/* Confirm Duplicate Mapping Re-Referral Modal */}
      {pendingDuplicateRefer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Re-Referral"
          className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-shell">
            <div>
              <h3 className="text-base font-bold text-brand dark:text-slate-100">
                Confirm Re-Referral
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {pendingDuplicateRefer.studentName}
                  {pendingDuplicateRefer.applicantId
                    ? ` (${pendingDuplicateRefer.applicantId})`
                    : ""}
                </span>{" "}
                has already been referred with the exact same institute, course,
                and scholarship mapping. Proceeding will send a fresh referral
                to the institute and reset its status to{" "}
                <span className="font-semibold">REFERRED</span>.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/40">
              {pendingDuplicateRefer.duplicates.map((dup, idx) => (
                <div
                  key={`${dup.instituteCode}-${idx}`}
                  className={
                    idx > 0
                      ? "border-t border-amber-200/80 pt-2 dark:border-amber-900/60"
                      : ""
                  }
                >
                  <p className="font-bold text-brand dark:text-slate-100">
                    {dup.instituteName} ({dup.instituteCode})
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    Course:{" "}
                    <span className="font-semibold">{dup.courseTitle}</span>
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    Scholarship:{" "}
                    <span className="font-semibold">
                      {dup.scholarshipLabel}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    Previous Status:{" "}
                    {dup.previousStatus === "DECLINED"
                      ? "Rejected"
                      : dup.previousStatus}
                  </p>
                </div>
              ))}
            </div>

            <div>
              <label htmlFor="field-adminstudentsclient-1949" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Reason / Note for Re-Referral
              </label>
              <textarea id="field-adminstudentsclient-1949"
                rows={3}
                maxLength={1000}
                value={reReferNote}
                onChange={(e) => setReReferNote(e.target.value)}
                placeholder="Enter reason or remarks for proceeding with this re-referral..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busyId === pendingDuplicateRefer.studentId}
                onClick={() => {
                  setPendingDuplicateRefer(null);
                  setReReferNote("");
                }}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === pendingDuplicateRefer.studentId}
                onClick={() =>
                  void executeRefer(
                    pendingDuplicateRefer.studentId,
                    pendingDuplicateRefer.instituteIds,
                    pendingDuplicateRefer.scholarshipId,
                    pendingDuplicateRefer.courseByInstitute,
                    true,
                    reReferNote,
                  )
                }
                className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {busyId === pendingDuplicateRefer.studentId
                  ? "Proceeding..."
                  : "Proceed"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mark Application for Review Modal */}
      {reviewTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mark Student Application for Review"
          className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleMarkReview}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-shell"
          >
            <div>
              <h3 className="text-base font-bold text-brand dark:text-slate-100">
                Mark Application for Review
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {reviewTarget.fullName} ({reviewTarget.applicantId}) will be
                required to re-submit their application form. Your comment below
                will only be visible to them during re-application.
              </p>
            </div>

            <div>
              <label htmlFor="field-adminstudentsclient-2022" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Review Comment (Required)
              </label>
              <textarea id="field-adminstudentsclient-2022"
                rows={4}
                required
                minLength={3}
                maxLength={2000}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Explain what needs to be corrected or re-uploaded..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submittingReview}
                onClick={() => {
                  setReviewTarget(null);
                  setReviewComment("");
                }}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
          </form>
        </div>
      )}

      {/* In-Portal Document Viewer Modal */}
      <PortalDocumentModal
        doc={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />
    </div>
  );
}
