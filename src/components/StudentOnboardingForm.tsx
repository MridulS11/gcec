"use client";

import { useCallback, useEffect, useState } from "react";

interface TranscriptDoc {
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
}

interface SubjectRow {
  subject: string;
  score: string;
}

interface StudentReferralItem {
  id: number;
  instituteId: number;
  instituteName: string;
  instituteCode: string;
  scholarshipTitle: string | null;
  scholarshipPercentage: number | null;
  status: string;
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

interface AppliedPreferencesData {
  institutes: AppliedInstituteItem[];
  courses: AppliedCourseItem[];
  scholarships: AppliedScholarshipItem[];
  appliedAt: string | null;
}

interface DiscoverInstitute {
  id: number;
  instituteCode: string;
  name: string;
  city: string;
  state: string;
  country: string;
}

interface DiscoverInstituteCourse {
  id: number;
  courseId: string;
  courseCode: string;
  title: string;
  masterCourseId: number | null;
  hasSpecialization: boolean;
  specializationName: string | null;
  instituteId: number;
  instituteName: string;
  instituteCode: string;
}

interface DiscoverMasterCourse {
  id: number;
  code: string;
  name: string;
  level: string;
}

interface DiscoverScholarship {
  id: number;
  title: string;
  percentage: number;
  eligibleMasterCourseIds: number[];
  eligibleInstituteIds: number[];
}

interface StudentProfile {
  id: number;
  applicantId: string;
  fullName: string;
  email: string;
  isValidated: boolean;
  coursePreference: string;
  appliedPreferences?: AppliedPreferencesData;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function StudentOnboardingForm() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [referrals, setReferrals] = useState<StudentReferralItem[]>([]);
  const [applicationStatus, setApplicationStatus] = useState<string | null>(
    null,
  );
  const [acceptingReferralId, setAcceptingReferralId] = useState<number | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Explore & Apply state (for approved students)
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoverInstitutes, setDiscoverInstitutes] = useState<
    DiscoverInstitute[]
  >([]);
  const [discoverInstituteCourses, setDiscoverInstituteCourses] = useState<
    DiscoverInstituteCourse[]
  >([]);
  const [discoverMasterCourses, setDiscoverMasterCourses] = useState<
    DiscoverMasterCourse[]
  >([]);
  const [discoverScholarships, setDiscoverScholarships] = useState<
    DiscoverScholarship[]
  >([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFilter, setSearchFilter] = useState<
    "ALL" | "INSTITUTES" | "COURSES" | "SCHOLARSHIPS"
  >("ALL");
  const [draftInstitutes, setDraftInstitutes] = useState<
    AppliedInstituteItem[]
  >([]);
  const [draftCourses, setDraftCourses] = useState<AppliedCourseItem[]>([]);
  const [draftScholarships, setDraftScholarships] = useState<
    AppliedScholarshipItem[]
  >([]);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [preferencesMsg, setPreferencesMsg] = useState<string | null>(null);

  // Section 1: Personal Information
  const [fullName, setFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [nationality, setNationality] = useState("");
  const [passportNo, setPassportNo] = useState("");
  const [phone, setPhone] = useState("");

  // Section 2: Secondary School Academic Information (shown by default)
  const [secInstitutionName, setSecInstitutionName] = useState("");
  const [secPassingYear, setSecPassingYear] = useState("");
  const [secOverallScore, setSecOverallScore] = useState("");
  const [secSubjects, setSecSubjects] = useState<SubjectRow[]>([
    { subject: "", score: "" },
  ]);
  const [secTranscript, setSecTranscript] = useState<TranscriptDoc | null>(
    null,
  );
  const [uploadingSec, setUploadingSec] = useState(false);

  // Section 3 (Optional): Graduation Academic Information (expandable below)
  const [includeGraduation, setIncludeGraduation] = useState(false);
  const [gradDegreeName, setGradDegreeName] = useState("");
  const [gradInstitutionName, setGradInstitutionName] = useState("");
  const [gradYear, setGradYear] = useState("");
  const [gradOverallScore, setGradOverallScore] = useState("");
  const [gradSubjects, setGradSubjects] = useState<SubjectRow[]>([
    { subject: "", score: "" },
  ]);
  const [gradTranscript, setGradTranscript] = useState<TranscriptDoc | null>(
    null,
  );
  const [uploadingGrad, setUploadingGrad] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/student/profile", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        const loadedProfile: StudentProfile | null = data.profile ?? null;
        setProfile(loadedProfile);
        setReferrals(data.referrals || []);
        setApplicationStatus(data.applicationStatus ?? null);
        const applied = loadedProfile?.appliedPreferences;
        setDraftInstitutes(
          Array.isArray(applied?.institutes) ? applied.institutes : [],
        );
        setDraftCourses(
          Array.isArray(applied?.courses) ? applied.courses : [],
        );
        setDraftScholarships(
          Array.isArray(applied?.scholarships) ? applied.scholarships : [],
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const isValidatedProfile = Boolean(profile?.isValidated);

  const loadDiscovery = useCallback(async () => {
    try {
      const res = await fetch("/api/student/discover", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setDiscoverError(null);
        setDiscoverInstitutes(data.institutes || []);
        setDiscoverInstituteCourses(data.instituteCourses || []);
        setDiscoverMasterCourses(data.masterCourses || []);
        setDiscoverScholarships(data.scholarships || []);
      } else {
        setDiscoverError(
          data?.error || "Failed to load institutes, courses, and scholarships.",
        );
      }
    } catch {
      setDiscoverError("Network error while loading discovery catalog.");
    } finally {
      setDiscoverLoading(false);
    }
  }, []);

  async function handleAcceptOffer(referralId: number) {
    setError(null);
    setAcceptingReferralId(referralId);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ACCEPT_OFFER", referralId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to accept offer.");
        return;
      }
      await loadProfile();
    } finally {
      setAcceptingReferralId(null);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => {
      void loadProfile();
    });
  }, [loadProfile]);

  useEffect(() => {
    if (!isValidatedProfile) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        setDiscoverLoading(true);
        void loadDiscovery();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isValidatedProfile, loadDiscovery]);

  function toggleInstituteInList(inst: DiscoverInstitute) {
    setPreferencesMsg(null);
    setDraftInstitutes((prev) =>
      prev.some((item) => item.id === inst.id)
        ? prev.filter((item) => item.id !== inst.id)
        : [
            ...prev,
            {
              id: inst.id,
              instituteCode: inst.instituteCode,
              name: inst.name,
              city: inst.city,
              country: inst.country,
            },
          ],
    );
  }

  function toggleCourseInList(courseItem: AppliedCourseItem) {
    setPreferencesMsg(null);
    setDraftCourses((prev) =>
      prev.some((item) => item.key === courseItem.key)
        ? prev.filter((item) => item.key !== courseItem.key)
        : [...prev, courseItem],
    );
  }

  function toggleScholarshipInList(sch: DiscoverScholarship) {
    setPreferencesMsg(null);
    setDraftScholarships((prev) =>
      prev.some((item) => item.id === sch.id)
        ? prev.filter((item) => item.id !== sch.id)
        : [
            ...prev,
            {
              id: sch.id,
              title: sch.title,
              percentage: sch.percentage,
            },
          ],
    );
  }

  async function handleApplyPreferences() {
    setError(null);
    setPreferencesMsg(null);
    setSavingPreferences(true);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_PREFERENCES",
          institutes: draftInstitutes,
          courses: draftCourses,
          scholarships: draftScholarships,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save applied preferences.");
        return;
      }
      setPreferencesMsg(
        "Your application preferences have been submitted to A2A.",
      );
      await loadProfile();
    } finally {
      setSavingPreferences(false);
    }
  }

  async function uploadTranscriptFile(
    e: React.ChangeEvent<HTMLInputElement>,
    target: "SECONDARY" | "GRADUATION",
  ) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setError(`"${file.name}" exceeds the 5 MB maximum file size.`);
      e.target.value = "";
      return;
    }

    const setBusy = target === "SECONDARY" ? setUploadingSec : setUploadingGrad;
    const setDoc = target === "SECONDARY" ? setSecTranscript : setGradTranscript;

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/student/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to upload transcript.");
        return;
      }
      setDoc(data.transcript);
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  function updateSubjectRow(
    target: "SECONDARY" | "GRADUATION",
    index: number,
    field: keyof SubjectRow,
    val: string,
  ) {
    const updater = target === "SECONDARY" ? setSecSubjects : setGradSubjects;
    updater((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: val } : row)),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!secTranscript) {
      setError(
        "Please upload your secondary school report card / transcript (max 5 MB).",
      );
      return;
    }

    const validSecSubjects = secSubjects.filter(
      (s) => s.subject.trim() && s.score.trim(),
    );
    if (validSecSubjects.length === 0) {
      setError(
        "Please enter at least one opted secondary school subject and its score.",
      );
      return;
    }

    let graduationPayload:
      | {
          degreeName: string;
          institutionName: string;
          graduationYear: string;
          overallScore: string;
          subjects: SubjectRow[];
          transcript: TranscriptDoc;
        }
      | undefined;

    if (includeGraduation) {
      if (!gradTranscript) {
        setError(
          "Please upload your graduation transcript / marksheet (max 5 MB).",
        );
        return;
      }
      const validGradSubjects = gradSubjects.filter(
        (s) => s.subject.trim() && s.score.trim(),
      );
      if (validGradSubjects.length === 0) {
        setError(
          "Please enter at least one opted graduation subject and its score.",
        );
        return;
      }
      graduationPayload = {
        degreeName: gradDegreeName,
        institutionName: gradInstitutionName,
        graduationYear: gradYear,
        overallScore: gradOverallScore,
        subjects: validGradSubjects,
        transcript: gradTranscript,
      };
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/student/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personal: {
            fullName,
            dateOfBirth,
            nationality,
            passportNo,
            phone,
          },
          secondarySchool: {
            institutionName: secInstitutionName,
            passingYear: secPassingYear,
            overallScore: secOverallScore,
            subjects: validSecSubjects,
            transcript: secTranscript,
          },
          graduation: graduationPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit student profile.");
        return;
      }
      setProfile(data.profile);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        Loading student profile...
      </div>
    );
  }

  if (profile) {
    const statusLabel =
      applicationStatus === "ACCEPTED"
        ? "Offer Accepted"
        : applicationStatus === "OFFERED"
          ? "Admission Offer Received"
          : applicationStatus === "REFERRED"
            ? "Referred to Institute(s)"
            : profile.isValidated
              ? "Verified Profile"
              : "Pending Validation";

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                  applicationStatus === "ACCEPTED"
                    ? "bg-[#0B1F3A] text-amber-300"
                    : applicationStatus === "OFFERED"
                      ? "bg-purple-100 text-purple-900"
                      : profile.isValidated
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                }`}
              >
                {statusLabel}
              </span>
              <h2 className="font-display mt-2 text-xl font-semibold text-[#0B1F3A]">
                {profile.fullName}
              </h2>
              <p className="text-xs text-slate-500">{profile.email}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Applicant ID
              </p>
              <p className="font-mono text-sm font-bold text-[#0B1F3A]">
                {profile.applicantId}
              </p>
            </div>
          </div>
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </p>
        )}

        {referrals.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <h3 className="text-base font-bold text-[#0B1F3A]">
              Institute Referrals &amp; Offers ({referrals.length})
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Track your referrals, scholarships, and accept an admission offer
              once extended by an institute.
            </p>
            <div className="mt-4 divide-y divide-slate-100 text-xs">
              {referrals.map((ref) => (
                <div
                  key={ref.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0B1F3A]">
                        {ref.instituteName}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        {ref.instituteCode}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          ref.status === "ACCEPTED"
                            ? "bg-[#0B1F3A] text-amber-300"
                            : ref.status === "OFFERED"
                              ? "bg-purple-100 text-purple-900"
                              : ref.status === "DECLINED"
                                ? "bg-slate-100 text-slate-500"
                                : "bg-blue-50 text-blue-800"
                        }`}
                      >
                        {ref.status}
                      </span>
                    </div>
                    {ref.scholarshipTitle && (
                      <p className="mt-1 text-xs font-semibold text-amber-800">
                        Scholarship: {ref.scholarshipTitle} (
                        {ref.scholarshipPercentage}%)
                      </p>
                    )}
                  </div>

                  {ref.status === "OFFERED" && (
                    <button
                      type="button"
                      disabled={acceptingReferralId === ref.id}
                      onClick={() => handleAcceptOffer(ref.id)}
                      className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                    >
                      {acceptingReferralId === ref.id
                        ? "Accepting..."
                        : "Accept Offer"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Approved Student: Search, Shortlist & Apply OR Pending Approval Banner */}
        {!profile.isValidated ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 shadow-2xs">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Profile Validation In Progress
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Your academic credentials are under review by A2A. Once approved,
              you will unlock Institute, Course, and Scholarship discovery here
              to build your preference list and apply.
            </p>
          </div>
        ) : applicationStatus === "ACCEPTED" ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  Applied Preferences (Locked)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Your preferences are locked because you have accepted an
                  admission offer.
                </p>
              </div>
              {profile.appliedPreferences?.appliedAt && (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
                  Applied on{" "}
                  {new Date(
                    profile.appliedPreferences.appliedAt,
                  ).toLocaleDateString()}
                </span>
              )}
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Institutes ({draftInstitutes.length})
                </p>
                {draftInstitutes.length === 0 ? (
                  <p className="mt-1 text-slate-400">None selected</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {draftInstitutes.map((inst) => (
                      <li key={inst.id} className="font-semibold text-[#0B1F3A]">
                        {inst.name}{" "}
                        <span className="font-mono text-[10px] text-slate-500">
                          ({inst.instituteCode})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Courses ({draftCourses.length})
                </p>
                {draftCourses.length === 0 ? (
                  <p className="mt-1 text-slate-400">None selected</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {draftCourses.map((c) => (
                      <li key={c.key} className="font-semibold text-[#0B1F3A]">
                        {c.title}{" "}
                        <span className="font-mono text-[10px] text-slate-500">
                          ({c.code})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Scholarships ({draftScholarships.length})
                </p>
                {draftScholarships.length === 0 ? (
                  <p className="mt-1 text-slate-400">None selected</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {draftScholarships.map((sch) => (
                      <li key={sch.id} className="font-semibold text-[#0B1F3A]">
                        {sch.title} ({sch.percentage}%)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        ) : (
          (() => {
            const q = searchQuery.trim().toLowerCase();
            const offeredMasterIds = new Set(
              discoverInstituteCourses
                .map((c) => c.masterCourseId)
                .filter((id): id is number => id !== null),
            );
            const activeCourseCountByInst = new Map<number, number>();
            for (const c of discoverInstituteCourses) {
              activeCourseCountByInst.set(
                c.instituteId,
                (activeCourseCountByInst.get(c.instituteId) ?? 0) + 1,
              );
            }

            const masterCourseMap = new Map(
              discoverMasterCourses.map((m) => [m.id, m] as const),
            );
            const instMap = new Map(
              discoverInstitutes.map((i) => [i.id, i] as const),
            );

            const allCourseChoices: AppliedCourseItem[] = [
              ...discoverInstituteCourses.map((c) => ({
                key: `inst-course-${c.id}`,
                courseId: c.id,
                masterCourseId: c.masterCourseId,
                code: c.courseCode,
                title: c.title,
                instituteName: c.instituteName,
                instituteCode: c.instituteCode,
              })),
              ...discoverMasterCourses
                .filter((m) => !offeredMasterIds.has(m.id))
                .map((m) => ({
                  key: `master-${m.id}`,
                  masterCourseId: m.id,
                  code: m.code,
                  title: m.name,
                })),
            ];

            const filteredInstitutes = discoverInstitutes.filter(
              (inst) =>
                !q ||
                inst.name.toLowerCase().includes(q) ||
                inst.instituteCode.toLowerCase().includes(q) ||
                inst.city.toLowerCase().includes(q) ||
                inst.country.toLowerCase().includes(q),
            );
            const filteredCourses = allCourseChoices.filter(
              (c) =>
                !q ||
                c.title.toLowerCase().includes(q) ||
                c.code.toLowerCase().includes(q) ||
                (c.instituteName?.toLowerCase().includes(q) ?? false) ||
                (c.instituteCode?.toLowerCase().includes(q) ?? false),
            );
            const filteredScholarships = discoverScholarships.filter(
              (sch) =>
                !q ||
                sch.title.toLowerCase().includes(q) ||
                `${sch.percentage}%`.includes(q),
            );

            const totalDraftCount =
              draftInstitutes.length +
              draftCourses.length +
              draftScholarships.length;
            const hasApplied = Boolean(profile.appliedPreferences?.appliedAt);

            return (
              <div className="grid gap-6 lg:grid-cols-3">
                {/* Search & Discovery Panel */}
                <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-2">
                  <div>
                    <h3 className="text-base font-bold text-[#0B1F3A]">
                      Explore Institutes, Courses &amp; Scholarships
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Search validated institutes, offered courses, and
                      published scholarships, add them to your list, and apply.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search institutes, courses, or scholarships..."
                      className="w-full flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-xs focus:border-blue-600 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "ALL", label: "All" },
                          { id: "INSTITUTES", label: "Institutes" },
                          { id: "COURSES", label: "Courses" },
                          { id: "SCHOLARSHIPS", label: "Scholarships" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSearchFilter(tab.id)}
                          className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                            searchFilter === tab.id
                              ? "bg-[#0B1F3A] text-white"
                              : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {discoverError && (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      {discoverError}
                    </p>
                  )}

                  {discoverLoading ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      Loading institutes, courses, and scholarships...
                    </p>
                  ) : (
                    <div className="max-h-[34rem] space-y-5 overflow-y-auto pr-1 text-xs">
                      {(searchFilter === "ALL" ||
                        searchFilter === "INSTITUTES") && (
                        <div>
                          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Validated Institutes ({filteredInstitutes.length})
                          </p>
                          {filteredInstitutes.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-slate-400">
                              No matching institutes found.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {filteredInstitutes.map((inst) => {
                                const added = draftInstitutes.some(
                                  (i) => i.id === inst.id,
                                );
                                const courseCount =
                                  activeCourseCountByInst.get(inst.id) ?? 0;
                                return (
                                  <div
                                    key={inst.id}
                                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-bold text-[#0B1F3A]">
                                        {inst.name}{" "}
                                        <span className="font-mono text-[10px] font-normal text-slate-500">
                                          ({inst.instituteCode})
                                        </span>
                                      </p>
                                      <p className="mt-0.5 text-[11px] text-slate-500">
                                        {inst.city}, {inst.country} ·{" "}
                                        {courseCount} active course
                                        {courseCount === 1 ? "" : "s"}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleInstituteInList(inst)
                                      }
                                      className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                                        added
                                          ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                                          : "bg-[#0B1F3A] text-white hover:bg-[#14325c]"
                                      }`}
                                    >
                                      {added ? "Added ✓" : "Add to List"}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {(searchFilter === "ALL" ||
                        searchFilter === "COURSES") && (
                        <div>
                          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Courses ({filteredCourses.length})
                          </p>
                          {filteredCourses.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-slate-400">
                              No matching courses found.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {filteredCourses.map((c) => {
                                const added = draftCourses.some(
                                  (item) => item.key === c.key,
                                );
                                return (
                                  <div
                                    key={c.key}
                                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="truncate font-bold text-[#0B1F3A]">
                                          {c.title}
                                        </span>
                                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 border border-slate-200">
                                          {c.code}
                                        </span>
                                        {!c.courseId && (
                                          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 border border-blue-200">
                                            Catalog
                                          </span>
                                        )}
                                      </div>
                                      {c.instituteName && (
                                        <p className="mt-0.5 text-[11px] text-slate-500">
                                          Offered by {c.instituteName} (
                                          {c.instituteCode})
                                        </p>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleCourseInList(c)}
                                      className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                                        added
                                          ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                                          : "bg-[#0B1F3A] text-white hover:bg-[#14325c]"
                                      }`}
                                    >
                                      {added ? "Added ✓" : "Add to List"}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {(searchFilter === "ALL" ||
                        searchFilter === "SCHOLARSHIPS") && (
                        <div>
                          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Published Scholarships ({filteredScholarships.length})
                          </p>
                          {filteredScholarships.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-slate-400">
                              No matching scholarships found.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {filteredScholarships.map((sch) => {
                                const added = draftScholarships.some(
                                  (item) => item.id === sch.id,
                                );
                                const courseNames =
                                  sch.eligibleMasterCourseIds
                                    ?.map(
                                      (id) =>
                                        masterCourseMap.get(id)?.code ?? null,
                                    )
                                    .filter(Boolean) ?? [];
                                const instNames =
                                  sch.eligibleInstituteIds
                                    ?.map(
                                      (id) =>
                                        instMap.get(id)?.instituteCode ?? null,
                                    )
                                    .filter(Boolean) ?? [];

                                return (
                                  <div
                                    key={sch.id}
                                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-[#0B1F3A]">
                                          {sch.title}
                                        </span>
                                        <span className="rounded-full bg-[#0B1F3A] px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                          {sch.percentage}% Coverage
                                        </span>
                                      </div>
                                      <p className="mt-0.5 text-[11px] text-slate-500">
                                        Courses:{" "}
                                        {courseNames.length > 0
                                          ? courseNames.join(", ")
                                          : "All Eligible"}{" "}
                                        · Institutes:{" "}
                                        {instNames.length > 0
                                          ? instNames.join(", ")
                                          : "All Eligible"}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleScholarshipInList(sch)
                                      }
                                      className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                                        added
                                          ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                                          : "bg-[#0B1F3A] text-white hover:bg-[#14325c]"
                                      }`}
                                    >
                                      {added ? "Added ✓" : "Add to List"}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* My Application List */}
                <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-base font-bold text-[#0B1F3A]">
                      My Application List ({totalDraftCount})
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Review shortlisted institutes, courses, and scholarships
                      before applying.
                    </p>
                    {profile.appliedPreferences?.appliedAt && (
                      <p className="mt-1.5 text-[11px] font-semibold text-emerald-700">
                        Last applied:{" "}
                        {new Date(
                          profile.appliedPreferences.appliedAt,
                        ).toLocaleString()}
                      </p>
                    )}
                  </div>

                  {preferencesMsg && (
                    <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                      {preferencesMsg}
                    </p>
                  )}

                  <div className="mt-4 flex-1 space-y-4 text-xs">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Institutes ({draftInstitutes.length})
                      </p>
                      {draftInstitutes.length === 0 ? (
                        <p className="mt-1 text-slate-400">
                          No institutes added yet.
                        </p>
                      ) : (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {draftInstitutes.map((inst) => (
                            <span
                              key={inst.id}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-800"
                            >
                              <span>
                                {inst.name} ({inst.instituteCode})
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${inst.name}`}
                                onClick={() =>
                                  setDraftInstitutes((prev) =>
                                    prev.filter((i) => i.id !== inst.id),
                                  )
                                }
                                className="text-slate-400 hover:text-red-600"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Courses ({draftCourses.length})
                      </p>
                      {draftCourses.length === 0 ? (
                        <p className="mt-1 text-slate-400">
                          No courses added yet.
                        </p>
                      ) : (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {draftCourses.map((c) => (
                            <span
                              key={c.key}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-medium text-blue-900"
                            >
                              <span>
                                {c.title} ({c.code})
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${c.title}`}
                                onClick={() =>
                                  setDraftCourses((prev) =>
                                    prev.filter((item) => item.key !== c.key),
                                  )
                                }
                                className="text-blue-400 hover:text-red-600"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Scholarships ({draftScholarships.length})
                      </p>
                      {draftScholarships.length === 0 ? (
                        <p className="mt-1 text-slate-400">
                          No scholarships added yet.
                        </p>
                      ) : (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {draftScholarships.map((sch) => (
                            <span
                              key={sch.id}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-900"
                            >
                              <span>
                                {sch.title} ({sch.percentage}%)
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${sch.title}`}
                                onClick={() =>
                                  setDraftScholarships((prev) =>
                                    prev.filter((item) => item.id !== sch.id),
                                  )
                                }
                                className="text-amber-500 hover:text-red-600"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingPreferences || totalDraftCount === 0}
                    onClick={handleApplyPreferences}
                    className="mt-6 w-full rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                  >
                    {savingPreferences
                      ? "Submitting..."
                      : hasApplied
                        ? "Update Applied Preferences"
                        : "Apply Preferences"}
                  </button>
                </div>
              </div>
            );
          })()
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs sm:p-8"
    >
      <div className="border-b border-slate-100 pb-4">
        <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-800">
          Student Sign-Up Registration Form
        </span>
        <h2 className="font-display mt-2 text-xl font-semibold text-[#0B1F3A]">
          Complete Personal &amp; Academic Details
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Submit your personal details, secondary school scores with opted
          subjects (plus graduation details if applicable), and your report
          card/transcript (max 5 MB each).
        </p>
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}

      {/* Section 1: Personal */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3A]">
          1. Personal Information
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="As on passport / national ID"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Date of Birth
            </label>
            <input
              type="date"
              required
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nationality
            </label>
            <input
              type="text"
              required
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              placeholder="e.g. Nepal"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Passport / National ID Number
            </label>
            <input
              type="text"
              required
              value={passportNo}
              onChange={(e) => setPassportNo(e.target.value)}
              placeholder="e.g. NP-8842109"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Contact Phone Number
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+977-9801234567"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Secondary School Information (Shown by Default) */}
      <div className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3A]">
              2. Secondary School Information
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Required academic record from your high school / secondary board.
            </p>
          </div>
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-blue-800 border border-blue-200">
            Default Qualification
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Secondary School Name
            </label>
            <input
              type="text"
              required
              value={secInstitutionName}
              onChange={(e) => setSecInstitutionName(e.target.value)}
              placeholder="School / Board attended"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Passing Year
            </label>
            <input
              type="text"
              required
              value={secPassingYear}
              onChange={(e) => setSecPassingYear(e.target.value)}
              placeholder="e.g. 2024"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Overall Score / GPA / Percentage
            </label>
            <input
              type="text"
              required
              value={secOverallScore}
              onChange={(e) => setSecOverallScore(e.target.value)}
              placeholder="e.g. 94.5% or 3.85 / 4.00"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Secondary School Opted Subjects & Scores */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Opted Subjects &amp; Scores
            </label>
            <button
              type="button"
              onClick={() =>
                setSecSubjects((prev) => [...prev, { subject: "", score: "" }])
              }
              className="text-xs font-bold text-blue-700 hover:underline"
            >
              + Add Subject
            </button>
          </div>

          <div className="space-y-2">
            {secSubjects.map((row, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={row.subject}
                  onChange={(e) =>
                    updateSubjectRow("SECONDARY", idx, "subject", e.target.value)
                  }
                  placeholder="Subject (e.g. Mathematics)"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={row.score}
                  onChange={(e) =>
                    updateSubjectRow("SECONDARY", idx, "score", e.target.value)
                  }
                  placeholder="Score / Grade (e.g. 98/100)"
                  className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                {secSubjects.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSecSubjects((prev) =>
                        prev.filter((_, i) => i !== idx),
                      )
                    }
                    className="rounded-lg border border-slate-200 px-2.5 text-xs text-slate-500 hover:bg-slate-50"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Secondary School Transcript Upload */}
        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Secondary School Report Card / Transcript (PDF, JPG, PNG — max 5 MB)
          </label>
          <input
            type="file"
            accept=".pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => uploadTranscriptFile(e, "SECONDARY")}
            disabled={uploadingSec}
            className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
          />
          {uploadingSec && (
            <p className="mt-1 text-xs text-blue-700">
              Uploading secondary school transcript...
            </p>
          )}
          {secTranscript && (
            <p className="mt-1.5 text-xs font-semibold text-emerald-700">
              Uploaded: {secTranscript.name} (
              {(secTranscript.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
            </p>
          )}
        </div>
      </div>

      {/* Section 3 (Optional): Graduation Academic Information Below */}
      <div className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3A]">
              3. Graduation Academic Information (Optional)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Add your undergraduate / bachelor&apos;s academic details if you
              are applying for postgraduate studies or have completed
              graduation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIncludeGraduation((prev) => !prev)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              includeGraduation
                ? "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                : "border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
            }`}
          >
            {includeGraduation
              ? "Remove Graduation Section"
              : "+ Add Graduation Academic Information"}
          </button>
        </div>

        {includeGraduation && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Degree / Program Name
                </label>
                <input
                  type="text"
                  required
                  value={gradDegreeName}
                  onChange={(e) => setGradDegreeName(e.target.value)}
                  placeholder="e.g. B.Tech in Computer Science"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  University / College Name
                </label>
                <input
                  type="text"
                  required
                  value={gradInstitutionName}
                  onChange={(e) => setGradInstitutionName(e.target.value)}
                  placeholder="University / College attended"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Graduation Year
                </label>
                <input
                  type="text"
                  required
                  value={gradYear}
                  onChange={(e) => setGradYear(e.target.value)}
                  placeholder="e.g. 2026"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Overall Score / CGPA / Percentage
                </label>
                <input
                  type="text"
                  required
                  value={gradOverallScore}
                  onChange={(e) => setGradOverallScore(e.target.value)}
                  placeholder="e.g. 8.9 CGPA or 86%"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Graduation Opted Subjects & Scores */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Graduation Subjects &amp; Scores
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setGradSubjects((prev) => [
                      ...prev,
                      { subject: "", score: "" },
                    ])
                  }
                  className="text-xs font-bold text-blue-700 hover:underline"
                >
                  + Add Subject
                </button>
              </div>

              <div className="space-y-2">
                {gradSubjects.map((row, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={row.subject}
                      onChange={(e) =>
                        updateSubjectRow(
                          "GRADUATION",
                          idx,
                          "subject",
                          e.target.value,
                        )
                      }
                      placeholder="Subject (e.g. Machine Learning)"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={row.score}
                      onChange={(e) =>
                        updateSubjectRow(
                          "GRADUATION",
                          idx,
                          "score",
                          e.target.value,
                        )
                      }
                      placeholder="Score / Grade (e.g. A+ / 9.2)"
                      className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    {gradSubjects.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setGradSubjects((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-500 hover:bg-slate-50"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Graduation Transcript Upload */}
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Graduation Transcript / Marksheet (PDF, JPG, PNG — max 5 MB)
              </label>
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => uploadTranscriptFile(e, "GRADUATION")}
                disabled={uploadingGrad}
                className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
              />
              {uploadingGrad && (
                <p className="mt-1 text-xs text-blue-700">
                  Uploading graduation transcript...
                </p>
              )}
              {gradTranscript && (
                <p className="mt-1.5 text-xs font-semibold text-emerald-700">
                  Uploaded: {gradTranscript.name} (
                  {(gradTranscript.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting || uploadingSec || uploadingGrad}
        className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
      >
        {submitting ? "Submitting Profile..." : "Submit Registration Form"}
      </button>
    </form>
  );
}
