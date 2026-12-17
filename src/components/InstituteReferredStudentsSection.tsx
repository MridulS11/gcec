"use client";

import { useCallback, useEffect, useState } from "react";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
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
  institutes?: { id: number; instituteCode: string; name: string }[];
  courses?: {
    key: string;
    code: string;
    title: string;
    instituteCode?: string;
  }[];
  scholarships?: { id: number; title: string; percentage: number }[];
  appliedAt?: string | null;
}

export interface ReferredStudentRecord {
  id: number;
  referralId?: number;
  referralStatus?: string;
  scholarshipTitle?: string | null;
  scholarshipPercentage?: number | null;
  referredAt?: string | null;
  offeredAt?: string | null;
  acceptedAt?: string | null;
  applicantId: string;
  fullName: string;
  email: string;
  personalInfo?: Record<string, string>;
  meritCredentials?: Record<string, unknown>;
  coursePreference: string;
  subjectPreferences: string[];
  educationalInfo: Record<string, string>;
  appliedPreferences?: AppliedPreferencesData;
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

export function InstituteReferredStudentsSection({
  students,
  canManage,
  extendingOfferId,
  onExtendOffer,
}: {
  students: ReferredStudentRecord[];
  canManage: boolean;
  extendingOfferId: number | null;
  onExtendOffer: (referralId: number) => Promise<void>;
}) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [expandedSubjects, setExpandedSubjects] = useState<
    Record<string, boolean>
  >({});
  const [viewingDoc, setViewingDoc] = useState<PortalDocumentItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pagedStudents, setPagedStudents] =
    useState<ReferredStudentRecord[]>(students);
  const [pagination, setPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, students.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);

  const fetchReferred = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (debouncedSearch.trim()) {
        params.set("q", debouncedSearch.trim());
      }
      const res = await fetch(
        `/api/institute/referred-students?${params.toString()}`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (res.ok) {
        setPagedStudents(data.students || []);
        if (data.pagination) setPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [page, pageSize, debouncedSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchReferred();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchReferred]);

  function toggleSubjects(key: string) {
    setExpandedSubjects((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function renderPersonalCard(st: ReferredStudentRecord) {
    const p = st.personalInfo || {};
    const rows: { label: string; value: string }[] = [
      { label: "Full Name", value: st.fullName },
      { label: "Email", value: st.email },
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
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">
          Personal Information
        </p>
        <dl className="mt-2 space-y-1.5">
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

  function renderMeritCard(st: ReferredStudentRecord) {
    const merit = st.meritCredentials || {};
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
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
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
                          title: `${st.fullName} — Certificate: ${cert.title}`,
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

  function renderEducationCards(st: ReferredStudentRecord) {
    const edu = st.educationalInfo || {};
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

    const secKey = `${st.id}-SEC`;
    const gradKey = `${st.id}-GRAD`;
    const secExpanded = Boolean(expandedSubjects[secKey]);
    const gradExpanded = Boolean(expandedSubjects[gradKey]);

    return (
      <>
        {/* Secondary Education */}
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
                    title: `${st.fullName} — Secondary Education Transcript`,
                    fileName:
                      edu.secondaryTranscriptName ||
                      (typeof st.meritCredentials?.secondaryTranscript ===
                      "string"
                        ? st.meritCredentials.secondaryTranscript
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

        {/* Graduation Education */}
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
                    title: `${st.fullName} — Graduation Transcript`,
                    fileName:
                      edu.graduationTranscriptName ||
                      (typeof st.meritCredentials?.graduationTranscript ===
                      "string"
                        ? st.meritCredentials.graduationTranscript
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

  return (
    <DataListShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Referred Students ({pagination.total})
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Validated scholarship applicants referred to your institute by A2A
            staff. Inspect each student&apos;s complete profile, credentials,
            and documents before extending an offer.
          </p>
        </div>
        <DataListSearchInput
          value={searchQuery}
          onChange={(next) => {
            setSearchQuery(next);
            setPage(1);
          }}
          placeholder="Search referred students, ID, scholarship..."
        />
      </div>

      <DataListContainer minWidthClass="min-w-[780px]">
        <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(160px,1.4fr)_minmax(150px,1.4fr)_130px_210px]">
          <DataListHeaderCell label="Student" sortable />
          <DataListHeaderCell label="Scholarship" sortable />
          <DataListHeaderCell label="Course / Preferences" sortable />
          <DataListHeaderCell label="Status" sortable />
          <DataListHeaderCell label="Actions" alignRight />
        </DataListHeader>

        {pagedStudents.length === 0 ? (
          <DataListEmpty
            message={
              !debouncedSearch.trim()
                ? "No students have been referred to your institute yet."
                : "No referred students match your search."
            }
          />
        ) : (
          <DataListBody>
            {pagedStudents.map((st) => {
              const rowKey = `${st.id}-${st.referralId ?? 0}`;
              const isOpen = expandedKey === rowKey;
              const prefs = st.appliedPreferences;
              const appliedMappings = prefs?.mappings ?? [];
              const hasApplied =
                appliedMappings.length > 0 ||
                (prefs?.courses?.length ?? 0) > 0 ||
                (prefs?.institutes?.length ?? 0) > 0 ||
                (prefs?.scholarships?.length ?? 0) > 0;
              const statusTone: DataListStatusTone =
                st.referralStatus === "ACCEPTED"
                  ? "success"
                  : st.referralStatus === "OFFERED"
                    ? "info"
                    : st.referralStatus === "DECLINED"
                      ? "danger"
                      : "warning";

              return (
                <DataListRow
                  key={rowKey}
                  columnsClass="grid-cols-[minmax(190px,2fr)_minmax(160px,1.4fr)_minmax(150px,1.4fr)_130px_210px]"
                  expandedContent={
                    isOpen ? (
                      <div className="space-y-4">
                        <div className="grid gap-4 md:grid-cols-2">
                          {renderPersonalCard(st)}
                          {renderMeritCard(st)}
                          {renderEducationCards(st)}
                        </div>

                        {/* Applied Preferences */}
                        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700 dark:bg-slate-900">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                              Applied Preferences (Institute · Course ·
                              Scholarship)
                            </p>
                            {hasApplied && prefs?.appliedAt && (
                              <DataListStatusBadge
                                tone="success"
                                label={`Applied ${new Date(prefs.appliedAt).toLocaleDateString()}`}
                              />
                            )}
                          </div>

                          {!hasApplied ? (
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
                                  <p className="font-bold text-[#0B1F3A] dark:text-slate-100">
                                    {m.instituteName}{" "}
                                    <span className="font-mono text-[10px] font-normal text-slate-500">
                                      ({m.instituteCode})
                                    </span>
                                  </p>
                                  <p className="mt-1 font-semibold text-blue-800 dark:text-blue-300">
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
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {prefs?.courses?.map((c) => (
                                <span
                                  key={c.key}
                                  className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-900"
                                >
                                  {c.title} ({c.code})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : undefined
                  }
                >
                  <DataListCell
                    primary={st.fullName}
                    secondary={`${st.applicantId} · ${st.email}`}
                  />
                  <DataListCell
                    primary={st.scholarshipTitle || "Merit Seat"}
                    secondary={
                      st.scholarshipPercentage != null
                        ? `${st.scholarshipPercentage}% tuition waiver`
                        : "Standard admission"
                    }
                  />
                  <DataListCell
                    primary={st.coursePreference || "See preferences"}
                    secondary={
                      appliedMappings.length > 0
                        ? `${appliedMappings.length} applied mapping(s)`
                        : "Referred by A2A"
                    }
                  />
                  <div>
                    <DataListStatusBadge
                      tone={statusTone}
                      label={st.referralStatus || "REFERRED"}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isOpen ? null : rowKey)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {isOpen ? "Hide Profile" : "Full Profile"}
                    </button>

                    {st.referralId &&
                      st.referralId > 0 &&
                      st.referralStatus === "REFERRED" &&
                      canManage && (
                        <button
                          type="button"
                          disabled={extendingOfferId === st.referralId}
                          onClick={async () => {
                            await onExtendOffer(st.referralId!);
                            await fetchReferred();
                          }}
                          className="rounded-xl bg-[#0B1F3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                        >
                          {extendingOfferId === st.referralId
                            ? "Offering..."
                            : "Extend Offer"}
                        </button>
                      )}
                  </div>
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

      <PortalDocumentModal
        doc={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />
    </DataListShell>
  );
}
