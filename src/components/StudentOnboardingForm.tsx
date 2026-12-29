"use client";

import { PublishProfileDetails } from "./PortalProfileInfo";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  SEEDED_LOCATIONS,
  formatPhoneDigitsForCountry,
  getDialCodeForCountry,
  getPhoneRuleForCountry,
  stripDialCode,
  validatePhoneForCountry,
} from "@/lib/locations";
import { showSnackbar } from "@/lib/snackbar";
import { sanitizeDecimalInput } from "@/lib/numeric-input";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";
import { ConfirmDeleteModal } from "./ActionModal";
import {
  deleteUploadedImages,
  ImageEditorModal,
  uploadEditedImage,
  type EditedImagePayload,
} from "./ImageEditorModal";
import { StudentExploreInstitutes } from "./StudentExploreInstitutes";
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
} from "./DataList";
import { SidebarToggle } from "./SidebarToggle";

interface TranscriptDoc {
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
}

type OverallCriteria =
  | ""
  | "PERCENTAGE"
  | "GPA_4"
  | "CGPA_10"
  | "GRADE"
  | "MARKS";

const OVERALL_CRITERIA_OPTIONS: {
  value: Exclude<OverallCriteria, "">;
  label: string;
  placeholder: string;
}[] = [
  { value: "PERCENTAGE", label: "Percentage (%)", placeholder: "e.g. 94.5%" },
  { value: "GPA_4", label: "GPA (4.0 Scale)", placeholder: "e.g. 3.85 / 4.00" },
  {
    value: "CGPA_10",
    label: "CGPA (10.0 Scale)",
    placeholder: "e.g. 9.1 / 10.0",
  },
  { value: "GRADE", label: "Letter / Overall Grade", placeholder: "e.g. A+" },
  {
    value: "MARKS",
    label: "Total Marks",
    placeholder: "e.g. 465 / 500",
  },
];

const HIGHEST_GRADE_OPTIONS = [
  "A+",
  "A*",
  "A",
  "O (Outstanding)",
  "A1",
  "7 (IB)",
  "1.0 (German)",
];

const SUBJECT_GRADE_OPTIONS_BY_SCALE: Record<string, string[]> = {
  "A+": ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"],
  "A*": ["A*", "A", "B", "C", "D", "E", "U"],
  A: ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D", "F"],
  "O (Outstanding)": ["O", "A+", "A", "B+", "B", "C", "P", "F"],
  A1: ["A1", "A2", "B1", "B2", "C1", "C2", "D", "E"],
  "7 (IB)": ["7", "6", "5", "4", "3", "2", "1"],
  "1.0 (German)": [
    "1.0",
    "1.3",
    "1.7",
    "2.0",
    "2.3",
    "2.7",
    "3.0",
    "3.3",
    "3.7",
    "4.0",
    "5.0",
  ],
};

function getSubjectGradeOptions(
  highestGrade: string,
  currentValue?: string,
): string[] {
  const base =
    SUBJECT_GRADE_OPTIONS_BY_SCALE[highestGrade] ??
    ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"];
  const trimmed = currentValue?.trim();
  if (trimmed && !base.includes(trimmed)) {
    return [trimmed, ...base];
  }
  return base;
}

const MAX_SCORE_PRESETS = ["100", "10", "4.0", "50"];

function getOverallPlaceholder(criteria: OverallCriteria): string {
  const match = OVERALL_CRITERIA_OPTIONS.find((o) => o.value === criteria);
  return match ? match.placeholder : "Select scoring criteria first";
}

function getOverallCriteriaMax(criteria: OverallCriteria): number | null {
  switch (criteria) {
    case "PERCENTAGE":
      return 100;
    case "GPA_4":
      return 4;
    case "CGPA_10":
      return 10;
    default:
      return null;
  }
}

function formatOverallScoreValue(
  criteria: OverallCriteria,
  rawScore: string,
): string {
  const trimmed = rawScore.trim();
  if (!trimmed) return "";
  switch (criteria) {
    case "PERCENTAGE":
      return trimmed.includes("%") ? trimmed : `${trimmed}%`;
    case "GPA_4":
      return trimmed.includes("/") ? trimmed : `${trimmed} / 4.00`;
    case "CGPA_10":
      return trimmed.includes("/") ? trimmed : `${trimmed} / 10.0`;
    case "GRADE":
      return `Grade ${trimmed}`;
    default:
      return trimmed;
  }
}

interface SubjectRow {
  subject: string;
  score: string;
  grade: string;
}

interface StudentReferralItem {
  id: number;
  instituteId: number;
  instituteName: string;
  instituteCode: string;
  courseCode?: string | null;
  courseTitle?: string | null;
  scholarshipTitle: string | null;
  scholarshipPercentage: number | null;
  status: string;
  referredAt?: string | null;
  offeredAt?: string | null;
  acceptedAt?: string | null;
}

interface CertificationItem {
  id: string;
  title: string;
  issuer: string;
  year: string;
  document?: TranscriptDoc | null;
}

interface ExtracurricularItem {
  id: string;
  activity: string;
  roleOrAchievement: string;
  year: string;
}

interface AppliedHistoryEntry {
  appliedAt: string;
  mappings: AppliedMappingItem[];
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
  courses?: { key: string; code: string; title: string }[];
  scholarships?: { id: number; title: string; percentage: number }[];
  history?: AppliedHistoryEntry[];
  appliedAt: string | null;
}

type SearchMode = "BY_INSTITUTE" | "BY_COURSE" | "BY_SCHOLARSHIP";
type StudentTab = "EXPLORE" | "EDIT_PROFILE" | "HISTORY" | "REFERRALS";

interface DiscoverInstitute {
  id: number;
  instituteCode: string;
  name: string;
  city: string;
  state: string;
  country: string;
  activeCourseCount?: number;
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
  matchingScholarshipCount?: number;
}

interface DiscoverCourseGroup {
  groupKey: string;
  masterCourseId: number | null;
  code: string;
  name: string;
  instituteCount: number;
}

interface DiscoverScholarship {
  id: number;
  title: string;
  percentage: number;
  eligibleMasterCourseIds: number[];
  eligibleInstituteIds: number[];
  eligiblePairCount?: number;
}

interface StudentProfile {
  id: number;
  applicantId: string;
  fullName: string;
  email: string;
  photoUrl?: string | null;
  isValidated: boolean;
  reviewRequired?: boolean;
  reviewComment?: string | null;
  coursePreference: string;
  personalInfo?: Record<string, string>;
  educationalInfo?: Record<string, string>;
  meritCredentials?: Record<string, unknown>;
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
  const [rejectingReferralId, setRejectingReferralId] = useState<number | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState<StudentTab>(() => {
    if (typeof window === "undefined") return "EXPLORE";
    const t = new URLSearchParams(window.location.search).get("tab");
    if (
      t === "EXPLORE" ||
      t === "EDIT_PROFILE" ||
      t === "HISTORY" ||
      t === "REFERRALS"
    ) {
      return t;
    }
    try {
      const saved = JSON.parse(
        window.sessionStorage.getItem("gcec_portal_nav_v1:STUDENT") || "null",
      ) as { tab?: string } | null;
      if (
        saved?.tab === "EXPLORE" ||
        saved?.tab === "EDIT_PROFILE" ||
        saved?.tab === "HISTORY" ||
        saved?.tab === "REFERRALS"
      ) {
        return saved.tab;
      }
    } catch {
      // ignore
    }
    return "EXPLORE";
  });
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(
    {},
  );

  useEffect(() => {
    const onNavigateTab = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: string }>).detail?.tab;
      if (
        tab === "EXPLORE" ||
        tab === "EDIT_PROFILE" ||
        tab === "HISTORY" ||
        tab === "REFERRALS"
      ) {
        setActiveTab(tab);
      }
    };
    window.addEventListener("gcec:navigate-tab", onNavigateTab);
    return () => {
      window.removeEventListener("gcec:navigate-tab", onNavigateTab);
    };
  }, []);
  const [exploreSubTab, setExploreSubTab] = useState<"EXPLORE" | "APPLY">(() => {
    if (typeof window === "undefined") return "EXPLORE";
    const sub = new URLSearchParams(window.location.search).get("sub");
    if (sub === "EXPLORE" || sub === "APPLY") return sub;
    try {
      const saved = JSON.parse(
        window.sessionStorage.getItem("gcec_portal_nav_v1:STUDENT") || "null",
      ) as { sub?: string } | null;
      if (saved?.sub === "EXPLORE" || saved?.sub === "APPLY") return saved.sub;
    } catch {
      // ignore
    }
    return "EXPLORE";
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        "gcec_portal_nav_v1:STUDENT",
        JSON.stringify({ tab: activeTab, sub: exploreSubTab }),
      );
      const url = new URL(window.location.href);
      url.searchParams.set("tab", activeTab);
      if (activeTab === "EXPLORE") {
        url.searchParams.set("sub", exploreSubTab);
      } else {
        url.searchParams.delete("sub");
      }
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    } catch {
      // ignore
    }
  }, [activeTab, exploreSubTab]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    itemName: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  // Edit Profile: Certifications & Extracurriculars
  const [certifications, setCertifications] = useState<CertificationItem[]>([]);
  const [extracurriculars, setExtracurriculars] = useState<
    ExtracurricularItem[]
  >([]);
  const [newCertTitle, setNewCertTitle] = useState("");
  const [newCertIssuer, setNewCertIssuer] = useState("");
  const [newCertYear, setNewCertYear] = useState("");
  const [newCertDoc, setNewCertDoc] = useState<TranscriptDoc | null>(null);
  const [uploadingCert, setUploadingCert] = useState(false);
  const [newExtraActivity, setNewExtraActivity] = useState("");
  const [newExtraRole, setNewExtraRole] = useState("");
  const [newExtraYear, setNewExtraYear] = useState("");
  const [savingExtras, setSavingExtras] = useState(false);
  const [extrasMsg, setExtrasMsg] = useState<string | null>(null);
  const [extrasError, setExtrasError] = useState<string | null>(null);

  // Explore & Apply state (for approved students)
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoverInstitutes, setDiscoverInstitutes] = useState<
    DiscoverInstitute[]
  >([]);
  const [discoverCourseGroups, setDiscoverCourseGroups] = useState<
    DiscoverCourseGroup[]
  >([]);
  const [discoverInstituteCourses, setDiscoverInstituteCourses] = useState<
    DiscoverInstituteCourse[]
  >([]);
  const [discoverScholarships, setDiscoverScholarships] = useState<
    DiscoverScholarship[]
  >([]);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedDiscoverSearch = useDebouncedValue(searchQuery, 250);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [discoverPageSize, setDiscoverPageSize] = useState(10);
  const [discoverPagination, setDiscoverPagination] = useState<PaginationMeta>(
    () => buildPaginationMeta(1, 10, 0),
  );

  const [historySearch, setHistorySearch] = useState("");
  const debouncedHistorySearch = useDebouncedValue(historySearch, 250);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(5);
  const [pagedHistoryEntries, setPagedHistoryEntries] = useState<
    AppliedHistoryEntry[]
  >([]);
  const [historyPagination, setHistoryPagination] = useState<PaginationMeta>(
    () => buildPaginationMeta(1, 5, 0),
  );
  const [historyFetching, setHistoryFetching] = useState(false);

  const [referralSearch, setReferralSearch] = useState("");
  const debouncedReferralSearch = useDebouncedValue(referralSearch, 250);
  const [referralPage, setReferralPage] = useState(1);
  const [referralPageSize, setReferralPageSize] = useState(10);
  const [pagedReferrals, setPagedReferrals] = useState<StudentReferralItem[]>(
    [],
  );
  const [referralPagination, setReferralPagination] = useState<PaginationMeta>(
    () => buildPaginationMeta(1, 10, 0),
  );
  const [referralFetching, setReferralFetching] = useState(false);

  const [searchMode, setSearchMode] = useState<SearchMode>("BY_INSTITUTE");
  const [selectedInst, setSelectedInst] = useState<DiscoverInstitute | null>(
    null,
  );
  const [selectedCourseGroup, setSelectedCourseGroup] =
    useState<DiscoverCourseGroup | null>(null);
  const [selectedCourseRow, setSelectedCourseRow] =
    useState<DiscoverInstituteCourse | null>(null);
  const [selectedScholarship, setSelectedScholarship] =
    useState<DiscoverScholarship | null>(null);
  const [draftMappings, setDraftMappings] = useState<AppliedMappingItem[]>([]);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [preferencesMsg, setPreferencesMsg] = useState<string | null>(null);

  // Section 1: Personal Information
  const [fullName, setFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [nationality, setNationality] = useState("");
  const [passportNo, setPassportNo] = useState("");
  const [phone, setPhone] = useState("");
  const [studentPhotoUrl, setStudentPhotoUrl] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const {
    fieldErrors,
    scheduleValidation,
    validateAll,
    setFieldError,
  } = useDelayedFieldValidation<
    | "fullName"
    | "dateOfBirth"
    | "nationality"
    | "passportNo"
    | "phone"
    | "photoUrl"
    | "interestedCourses"
  >({
    fullName: () =>
      fullName.trim().length < 2 ? "Please enter your full name." : undefined,
    dateOfBirth: () =>
      !dateOfBirth ? "Please select your date of birth." : undefined,
    nationality: () =>
      !nationality || !phoneDialCode
        ? "Please select your country / nationality."
        : undefined,
    passportNo: () =>
      passportNo.trim().length < 4
        ? "Please enter your passport / national ID number."
        : undefined,
    phone: () => {
      const check = validatePhoneForCountry(phone, nationality);
      return check.valid
        ? undefined
        : check.error || "Please enter a valid contact phone number.";
    },
    photoUrl: () =>
      !studentPhotoUrl
        ? "Please upload your profile photo (JPG / PNG / WEBP, max 5 MB)."
        : undefined,
    interestedCourses: () =>
      interestedCourses.length === 0
        ? "Please select at least 1 course of interest (up to 5)."
        : undefined,
  });
  const [masterCourseOptions, setMasterCourseOptions] = useState<
    { id: number; code: string; name: string; level: string }[]
  >([]);
  const [courseInterestQuery, setCourseInterestQuery] = useState("");
  const [interestedCourses, setInterestedCourses] = useState<
    { masterCourseId: number; code: string; title: string }[]
  >([]);
  const hydratedFormRef = useRef(false);

  // Section 2: Secondary School Academic Information (shown by default)
  const [secInstitutionName, setSecInstitutionName] = useState("");
  const [secPassingYear, setSecPassingYear] = useState("");
  const [secOverallCriteria, setSecOverallCriteria] =
    useState<OverallCriteria>("");
  const [secOverallScore, setSecOverallScore] = useState("");
  const [secOverallScoreError, setSecOverallScoreError] = useState<
    string | null
  >(null);
  const [secSubjectScoreErrorByIdx, setSecSubjectScoreErrorByIdx] = useState<
    Record<number, string>
  >({});
  const [secUseSubjectScore, setSecUseSubjectScore] = useState(false);
  const [secMaxSubjectScore, setSecMaxSubjectScore] = useState("");
  const [secUseSubjectGrade, setSecUseSubjectGrade] = useState(false);
  const [secMaxSubjectGrade, setSecMaxSubjectGrade] = useState("");
  const [secSubjects, setSecSubjects] = useState<SubjectRow[]>([
    { subject: "", score: "", grade: "" },
  ]);
  const [secTranscript, setSecTranscript] = useState<TranscriptDoc | null>(
    null,
  );
  const [uploadingSec, setUploadingSec] = useState(false);
  const [secTranscriptError, setSecTranscriptError] = useState<string | null>(
    null,
  );
  const [gradTranscriptError, setGradTranscriptError] = useState<string | null>(
    null,
  );
  const [certUploadError, setCertUploadError] = useState<string | null>(null);

  // Section 3 (Optional): Graduation Academic Information (expandable below)
  const [includeGraduation, setIncludeGraduation] = useState(false);
  const [gradDegreeName, setGradDegreeName] = useState("");
  const [gradInstitutionName, setGradInstitutionName] = useState("");
  const [gradYear, setGradYear] = useState("");
  const [gradOverallCriteria, setGradOverallCriteria] =
    useState<OverallCriteria>("");
  const [gradOverallScore, setGradOverallScore] = useState("");
  const [gradOverallScoreError, setGradOverallScoreError] = useState<
    string | null
  >(null);
  const [gradSubjectScoreErrorByIdx, setGradSubjectScoreErrorByIdx] = useState<
    Record<number, string>
  >({});
  const [gradUseSubjectScore, setGradUseSubjectScore] = useState(false);
  const [gradMaxSubjectScore, setGradMaxSubjectScore] = useState("");
  const [gradUseSubjectGrade, setGradUseSubjectGrade] = useState(false);
  const [gradMaxSubjectGrade, setGradMaxSubjectGrade] = useState("");
  const [gradSubjects, setGradSubjects] = useState<SubjectRow[]>([
    { subject: "", score: "", grade: "" },
  ]);
  const [gradTranscript, setGradTranscript] = useState<TranscriptDoc | null>(
    null,
  );
  const [uploadingGrad, setUploadingGrad] = useState(false);

  const phoneDialCode = getDialCodeForCountry(nationality);
  const secSubjectsReady =
    (secUseSubjectScore || secUseSubjectGrade) &&
    (!secUseSubjectScore || Number(secMaxSubjectScore) > 0) &&
    (!secUseSubjectGrade || secMaxSubjectGrade.trim() !== "");
  const gradSubjectsReady =
    (gradUseSubjectScore || gradUseSubjectGrade) &&
    (!gradUseSubjectScore || Number(gradMaxSubjectScore) > 0) &&
    (!gradUseSubjectGrade || gradMaxSubjectGrade.trim() !== "");

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/student/profile", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        const loadedProfile: StudentProfile | null = data.profile ?? null;
        const accountName =
          typeof data.accountName === "string" ? data.accountName.trim() : "";
        setProfile(loadedProfile);
        setReferrals(data.referrals || []);
        setApplicationStatus(data.applicationStatus ?? null);
        const applied = loadedProfile?.appliedPreferences;
        setDraftMappings(
          Array.isArray(applied?.mappings) ? applied.mappings : [],
        );
        const merit = loadedProfile?.meritCredentials ?? {};
        setCertifications(
          Array.isArray(merit.certifications)
            ? (merit.certifications as CertificationItem[])
            : [],
        );
        setExtracurriculars(
          Array.isArray(merit.extracurriculars)
            ? (merit.extracurriculars as ExtracurricularItem[])
            : [],
        );
        const savedInterestedTop = (
          applied as {
            interestedCourses?: {
              masterCourseId: number;
              code: string;
              title: string;
            }[];
          } | null
        )?.interestedCourses;
        if (Array.isArray(savedInterestedTop) && !hydratedFormRef.current) {
          setInterestedCourses(savedInterestedTop.slice(0, 5));
        }

        // Hydrate form fields once for fresh signup (accountName) or review re-application
        if (!hydratedFormRef.current) {
          hydratedFormRef.current = true;
          if (!loadedProfile) {
            if (accountName) setFullName(accountName);
          } else if (loadedProfile.reviewRequired) {
            const pInfo = loadedProfile.personalInfo ?? {};
            const eInfo = loadedProfile.educationalInfo ?? {};
            const loadedCountry = pInfo.nationality ?? "";
            const dial = getDialCodeForCountry(loadedCountry);
            const rawPhone = pInfo.phone ?? "";
            const localDigits = dial
              ? stripDialCode(rawPhone, dial)
              : rawPhone.replace(/\D/g, "");

            setFullName(loadedProfile.fullName || accountName || "");
            setDateOfBirth(pInfo.dateOfBirth ?? "");
            setNationality(loadedCountry);
            setPassportNo(pInfo.passportNo ?? "");
            setPhone(
              loadedCountry
                ? formatPhoneDigitsForCountry(localDigits, loadedCountry)
                : localDigits,
            );
            setStudentPhotoUrl(pInfo.photoUrl ?? loadedProfile.photoUrl ?? "");

            // Interested courses (up to 5)
            const savedInterested = (
              applied as {
                interestedCourses?: {
                  masterCourseId: number;
                  code: string;
                  title: string;
                }[];
              } | null
            )?.interestedCourses;
            if (Array.isArray(savedInterested)) {
              setInterestedCourses(savedInterested.slice(0, 5));
            }

            // Secondary School pre-fill
            setSecInstitutionName(eInfo.secondarySchool ?? "");
            setSecPassingYear(eInfo.secondaryPassingYear ?? "");
            if (eInfo.secondaryOverallCriteria) {
              setSecOverallCriteria(
                eInfo.secondaryOverallCriteria as OverallCriteria,
              );
            }
            setSecOverallScore(
              (eInfo.secondaryOverallScore ?? "").replace(/[^\d.A-Za-z+-]/g, ""),
            );
            if (eInfo.secondarySubjectScoring) {
              try {
                const parsedScoring = JSON.parse(
                  eInfo.secondarySubjectScoring,
                ) as {
                  useScore?: boolean;
                  maxScore?: string;
                  useGrade?: boolean;
                  maxGrade?: string;
                };
                setSecUseSubjectScore(Boolean(parsedScoring.useScore));
                setSecMaxSubjectScore(parsedScoring.maxScore ?? "");
                setSecUseSubjectGrade(Boolean(parsedScoring.useGrade));
                setSecMaxSubjectGrade(parsedScoring.maxGrade ?? "");
              } catch {
                // ignore malformed scoring json
              }
            }
            if (eInfo.secondarySubjects) {
              const rows = eInfo.secondarySubjects
                .split(",")
                .map((chunk) => chunk.trim())
                .filter(Boolean)
                .map((chunk) => {
                  const m = chunk.match(/^(.+?)\s*\((.+)\)$/);
                  const subj = m ? m[1].trim() : chunk;
                  const val = m ? m[2].trim() : "";
                  const scoreMatch = val.match(/^([\d.]+)\//);
                  const gradeMatch = val.match(/Grade\s+([^(\s·]+)/i);
                  return {
                    subject: subj,
                    score: scoreMatch ? scoreMatch[1] : "",
                    grade: gradeMatch ? gradeMatch[1] : "",
                  };
                });
              if (rows.length > 0) setSecSubjects(rows);
            }
            if (eInfo.secondaryTranscriptUrl && eInfo.secondaryTranscriptName) {
              setSecTranscript({
                name: eInfo.secondaryTranscriptName,
                sizeBytes: 1024,
                mimeType: eInfo.secondaryTranscriptMime || "application/pdf",
                url: eInfo.secondaryTranscriptUrl,
              });
            }

            // Graduation pre-fill (if previously provided)
            if (eInfo.graduationDegree || eInfo.graduationInstitution) {
              setIncludeGraduation(true);
              setGradDegreeName(eInfo.graduationDegree ?? "");
              setGradInstitutionName(eInfo.graduationInstitution ?? "");
              setGradYear(eInfo.graduationYear ?? "");
              if (eInfo.graduationOverallCriteria) {
                setGradOverallCriteria(
                  eInfo.graduationOverallCriteria as OverallCriteria,
                );
              }
              setGradOverallScore(
                (eInfo.graduationOverallScore ?? "").replace(
                  /[^\d.A-Za-z+-]/g,
                  "",
                ),
              );
              if (eInfo.graduationSubjectScoring) {
                try {
                  const parsedScoring = JSON.parse(
                    eInfo.graduationSubjectScoring,
                  ) as {
                    useScore?: boolean;
                    maxScore?: string;
                    useGrade?: boolean;
                    maxGrade?: string;
                  };
                  setGradUseSubjectScore(Boolean(parsedScoring.useScore));
                  setGradMaxSubjectScore(parsedScoring.maxScore ?? "");
                  setGradUseSubjectGrade(Boolean(parsedScoring.useGrade));
                  setGradMaxSubjectGrade(parsedScoring.maxGrade ?? "");
                } catch {
                  // ignore malformed scoring json
                }
              }
              if (eInfo.graduationSubjects) {
                const rows = eInfo.graduationSubjects
                  .split(",")
                  .map((chunk) => chunk.trim())
                  .filter(Boolean)
                  .map((chunk) => {
                    const m = chunk.match(/^(.+?)\s*\((.+)\)$/);
                    const subj = m ? m[1].trim() : chunk;
                    const val = m ? m[2].trim() : "";
                    const scoreMatch = val.match(/^([\d.]+)\//);
                    const gradeMatch = val.match(/Grade\s+([^(\s·]+)/i);
                    return {
                      subject: subj,
                      score: scoreMatch ? scoreMatch[1] : "",
                      grade: gradeMatch ? gradeMatch[1] : "",
                    };
                  });
                if (rows.length > 0) setGradSubjects(rows);
              }
              if (
                eInfo.graduationTranscriptUrl &&
                eInfo.graduationTranscriptName
              ) {
                setGradTranscript({
                  name: eInfo.graduationTranscriptName,
                  sizeBytes: 1024,
                  mimeType: eInfo.graduationTranscriptMime || "application/pdf",
                  url: eInfo.graduationTranscriptUrl,
                });
              }
            }
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/master-courses", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            masterCourses?: {
              id: number;
              code: string;
              name: string;
              level: string;
            }[];
          } | null,
        ) => {
          if (!active || !data?.masterCourses) return;
          setMasterCourseOptions(data.masterCourses);
        },
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isValidatedProfile = Boolean(profile?.isValidated);

  const loadDiscovery = useCallback(async () => {
    if (!isValidatedProfile) return;
    setDiscoverLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(discoverPage),
        pageSize: String(discoverPageSize),
      });
      if (debouncedDiscoverSearch.trim()) {
        params.set("q", debouncedDiscoverSearch.trim());
      }

      if (searchMode === "BY_INSTITUTE") {
        if (!selectedInst) {
          params.set("entity", "institutes");
        } else if (!selectedCourseRow) {
          params.set("entity", "courses");
          params.set("instituteId", String(selectedInst.id));
        } else {
          params.set("entity", "scholarships");
          params.set("instituteId", String(selectedCourseRow.instituteId));
          params.set(
            "masterCourseId",
            selectedCourseRow.masterCourseId !== null
              ? String(selectedCourseRow.masterCourseId)
              : "null",
          );
        }
      } else if (searchMode === "BY_COURSE") {
        if (!selectedCourseGroup) {
          params.set("entity", "courses");
        } else if (!selectedCourseRow) {
          params.set("entity", "institutes");
          if (selectedCourseGroup.masterCourseId !== null) {
            params.set(
              "masterCourseId",
              String(selectedCourseGroup.masterCourseId),
            );
          } else {
            params.set("courseCode", selectedCourseGroup.code);
          }
        } else {
          params.set("entity", "scholarships");
          params.set("instituteId", String(selectedCourseRow.instituteId));
          params.set(
            "masterCourseId",
            selectedCourseRow.masterCourseId !== null
              ? String(selectedCourseRow.masterCourseId)
              : "null",
          );
        }
      } else {
        if (!selectedScholarship) {
          params.set("entity", "scholarships");
        } else {
          params.set("entity", "pairs");
          params.set("scholarshipId", String(selectedScholarship.id));
        }
      }

      const entity = params.get("entity");
      const res = await fetch(`/api/student/discover?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setDiscoverError(null);
        const items = Array.isArray(data.items) ? data.items : [];
        if (entity === "institutes" && !selectedCourseGroup) {
          setDiscoverInstitutes(items as DiscoverInstitute[]);
        } else if (entity === "courses" && !selectedInst) {
          setDiscoverCourseGroups(items as DiscoverCourseGroup[]);
        } else if (entity === "scholarships" && !selectedCourseRow) {
          setDiscoverScholarships(items as DiscoverScholarship[]);
        } else if (entity === "scholarships" && selectedCourseRow) {
          setDiscoverScholarships(items as DiscoverScholarship[]);
        } else {
          setDiscoverInstituteCourses(items as DiscoverInstituteCourse[]);
        }
        if (data.pagination) setDiscoverPagination(data.pagination);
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
  }, [
    isValidatedProfile,
    discoverPage,
    discoverPageSize,
    debouncedDiscoverSearch,
    searchMode,
    selectedInst,
    selectedCourseGroup,
    selectedCourseRow,
    selectedScholarship,
  ]);

  const fetchHistoryPage = useCallback(async () => {
    if (!profile) return;
    setHistoryFetching(true);
    try {
      const params = new URLSearchParams({
        section: "history",
        page: String(historyPage),
        pageSize: String(historyPageSize),
      });
      if (debouncedHistorySearch.trim()) {
        params.set("q", debouncedHistorySearch.trim());
      }
      const res = await fetch(`/api/student/profile?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedHistoryEntries(data.historyEntries || []);
        if (data.pagination) setHistoryPagination(data.pagination);
      }
    } finally {
      setHistoryFetching(false);
    }
  }, [profile, historyPage, historyPageSize, debouncedHistorySearch]);

  const fetchReferralsPage = useCallback(async () => {
    if (!profile) return;
    setReferralFetching(true);
    try {
      const params = new URLSearchParams({
        section: "referrals",
        page: String(referralPage),
        pageSize: String(referralPageSize),
      });
      if (debouncedReferralSearch.trim()) {
        params.set("q", debouncedReferralSearch.trim());
      }
      const res = await fetch(`/api/student/profile?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedReferrals(data.referrals || []);
        if (data.pagination) setReferralPagination(data.pagination);
      }
    } finally {
      setReferralFetching(false);
    }
  }, [profile, referralPage, referralPageSize, debouncedReferralSearch]);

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
        const msg = data.error || "Failed to accept offer.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const autoRejected = Number(data.autoRejectedCount) || 0;
      showSnackbar(
        autoRejected > 0
          ? `Admission offer accepted! ${autoRejected} other pending offer${autoRejected === 1 ? "" : "s"} automatically rejected.`
          : "Admission offer accepted!",
      );
      await Promise.all([loadProfile(), fetchReferralsPage()]);
    } finally {
      setAcceptingReferralId(null);
    }
  }

  async function handleRejectOffer(referralId: number) {
    setError(null);
    setRejectingReferralId(referralId);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REJECT_OFFER", referralId }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to reject offer.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar("Admission offer rejected.");
      await Promise.all([loadProfile(), fetchReferralsPage()]);
    } finally {
      setRejectingReferralId(null);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => {
      void loadProfile();
    });
  }, [loadProfile]);

  useEffect(() => {
    if (
      !isValidatedProfile ||
      activeTab !== "EXPLORE" ||
      exploreSubTab !== "APPLY"
    ) {
      return;
    }
    const id = setTimeout(() => {
      void loadDiscovery();
    }, 0);
    return () => clearTimeout(id);
  }, [isValidatedProfile, activeTab, exploreSubTab, loadDiscovery]);

  useEffect(() => {
    if (!profile || activeTab !== "HISTORY") return;
    const id = setTimeout(() => {
      void fetchHistoryPage();
    }, 0);
    return () => clearTimeout(id);
  }, [profile, activeTab, fetchHistoryPage]);

  useEffect(() => {
    if (!profile || activeTab !== "REFERRALS") return;
    const id = setTimeout(() => {
      void fetchReferralsPage();
    }, 0);
    return () => clearTimeout(id);
  }, [profile, activeTab, fetchReferralsPage]);

  function switchSearchMode(nextMode: SearchMode) {
    setSearchMode(nextMode);
    setSearchQuery("");
    setDiscoverPage(1);
    setSelectedInst(null);
    setSelectedCourseGroup(null);
    setSelectedCourseRow(null);
    setSelectedScholarship(null);
  }

  function resetHierarchy() {
    setSearchQuery("");
    setDiscoverPage(1);
    setSelectedInst(null);
    setSelectedCourseGroup(null);
    setSelectedCourseRow(null);
    setSelectedScholarship(null);
  }

  function buildMappingItem(
    instCourse: DiscoverInstituteCourse,
    sch: DiscoverScholarship | null,
  ): AppliedMappingItem {
    return {
      key: `${instCourse.instituteId}:${instCourse.id}:${sch?.id ?? 0}`,
      instituteId: instCourse.instituteId,
      instituteName: instCourse.instituteName,
      instituteCode: instCourse.instituteCode,
      courseId: instCourse.id,
      courseCode: instCourse.courseCode,
      courseTitle: instCourse.title,
      masterCourseId: instCourse.masterCourseId,
      scholarshipId: sch?.id ?? null,
      scholarshipTitle: sch?.title ?? null,
      scholarshipPercentage: sch?.percentage ?? null,
    };
  }

  function toggleMappingInList(
    instCourse: DiscoverInstituteCourse,
    sch: DiscoverScholarship | null,
  ) {
    setPreferencesMsg(null);
    const item = buildMappingItem(instCourse, sch);
    setDraftMappings((prev) =>
      prev.some((m) => m.key === item.key)
        ? prev.filter((m) => m.key !== item.key)
        : [...prev, item],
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
          mappings: draftMappings,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to save applied preferences.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setPreferencesMsg(
        "Your application preferences have been submitted to A2A.",
      );
      showSnackbar("Application preferences submitted to A2A.");
      await Promise.all([loadProfile(), fetchHistoryPage()]);
    } finally {
      setSavingPreferences(false);
    }
  }

  async function uploadCertificateFile(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    setCertUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setCertUploadError(`"${file.name}" exceeds the 5 MB maximum file size.`);
      e.target.value = "";
      return;
    }
    setUploadingCert(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/student/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to upload certificate.";
        setCertUploadError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setNewCertDoc(data.transcript);
      showSnackbar(`Uploaded certificate "${file.name}".`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error while uploading certificate.";
      setCertUploadError(msg);
      showSnackbar(msg, "error");
    } finally {
      setUploadingCert(false);
      e.target.value = "";
    }
  }

  function handleAddCertification() {
    setError(null);
    setExtrasMsg(null);
    if (newCertTitle.trim().length < 2 || newCertIssuer.trim().length < 2) {
      setError(
        "Please enter both the certification title and issuing organization.",
      );
      return;
    }
    const item: CertificationItem = {
      id: `cert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: newCertTitle.trim(),
      issuer: newCertIssuer.trim(),
      year: newCertYear.trim(),
      document: newCertDoc,
    };
    setCertifications((prev) => [...prev, item]);
    setNewCertTitle("");
    setNewCertIssuer("");
    setNewCertYear("");
    setNewCertDoc(null);
  }

  function handleAddExtracurricular() {
    setError(null);
    setExtrasMsg(null);
    if (newExtraActivity.trim().length < 2) {
      setError("Please enter the extracurricular activity name.");
      return;
    }
    const item: ExtracurricularItem = {
      id: `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      activity: newExtraActivity.trim(),
      roleOrAchievement: newExtraRole.trim(),
      year: newExtraYear.trim(),
    };
    setExtracurriculars((prev) => [...prev, item]);
    setNewExtraActivity("");
    setNewExtraRole("");
    setNewExtraYear("");
  }

  async function handleSaveProfileExtras() {
    setError(null);
    setExtrasMsg(null);
    setExtrasError(null);
    const frozen =
      referrals.length > 0 ||
      applicationStatus === "REFERRED" ||
      applicationStatus === "OFFERED" ||
      applicationStatus === "ACCEPTED";
    if (frozen) {
      setExtrasError(
        "Your profile is frozen because you have already been referred to an institute.",
      );
      return;
    }
    if (interestedCourses.length === 0) {
      setExtrasError(
        "Please select at least 1 course of interest (up to 5).",
      );
      return;
    }
    setSavingExtras(true);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_PROFILE_EXTRAS",
          certifications,
          extracurriculars,
          interestedCourses,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to save profile updates.";
        setExtrasError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setExtrasMsg(
        "Profile updated. Course preferences and certifications have been saved.",
      );
      showSnackbar("Profile updated successfully.");
      await loadProfile();
    } finally {
      setSavingExtras(false);
    }
  }

  async function uploadTranscriptFile(
    e: React.ChangeEvent<HTMLInputElement>,
    target: "SECONDARY" | "GRADUATION",
  ) {
    const setFieldErr =
      target === "SECONDARY" ? setSecTranscriptError : setGradTranscriptError;
    setFieldErr(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setFieldErr(`"${file.name}" exceeds the 5 MB maximum file size.`);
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
        const msg = data.error || "Failed to upload transcript.";
        setFieldErr(msg);
        showSnackbar(msg, "error");
        return;
      }
      setDoc(data.transcript);
      setFieldErr(null);
      showSnackbar(`Uploaded transcript "${file.name}".`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error while uploading transcript.";
      setFieldErr(msg);
      showSnackbar(msg, "error");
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

  function handleStudentPhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setFieldError("photoUrl", undefined);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFieldError("photoUrl", "Student photo must be a JPG, PNG, or WEBP image.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFieldError("photoUrl", `Photo "${file.name}" exceeds the 5 MB limit.`);
      return;
    }

    setPendingPhotoFile(file);
  }

  async function handleConfirmStudentPhotoEdit(payload: EditedImagePayload) {
    setUploadingPhoto(true);
    setFieldError("photoUrl", undefined);
    try {
      const result = await uploadEditedImage({
        originalFile: payload.originalFile,
        processedBlob: payload.processedBlob,
        slot: "student_photo",
      });
      setStudentPhotoUrl(result.url);
      setFieldError("photoUrl", undefined);
      setPendingPhotoFile(null);
      showSnackbar(
        "Student photo processed & saved in WebP (Original, Processed, WebP & Thumbnail).",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Photo upload failed.";
      setFieldError("photoUrl", msg);
      setPendingPhotoFile(null);
      showSnackbar(msg, "error");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const validation = validateAll([
      "fullName",
      "dateOfBirth",
      "nationality",
      "passportNo",
      "phone",
      "photoUrl",
      "interestedCourses",
    ]);
    if (!validation.valid) {
      setError(
        validation.firstError || "Please fix the highlighted fields.",
      );
      return;
    }
    const phoneCheck = validatePhoneForCountry(phone, nationality);

    if (!secOverallCriteria) {
      setError(
        "Please choose the overall scoring criteria for your secondary school record.",
      );
      return;
    }

    if (!secSubjectsReady) {
      setError(
        "Please select Score and/or Grade for secondary school subjects and specify the highest value possible.",
      );
      return;
    }

    if (!secTranscript) {
      const msg =
        "Please upload your secondary school report card / transcript (max 5 MB).";
      setSecTranscriptError(msg);
      setError(msg);
      return;
    }

    const formatAndValidateSubjects = (
      rows: SubjectRow[],
      opts: {
        useScore: boolean;
        maxScore: string;
        useGrade: boolean;
        maxGrade: string;
        label: string;
      },
    ): { subjects?: { subject: string; score: string }[]; error?: string } => {
      const nonEmpty = rows.filter((r) => r.subject.trim());
      if (nonEmpty.length === 0) {
        return {
          error: `Please enter at least one opted ${opts.label} subject.`,
        };
      }
      const maxNum = Number(opts.maxScore);
      const formatted: { subject: string; score: string }[] = [];
      for (const r of nonEmpty) {
        const parts: string[] = [];
        if (opts.useScore) {
          const valStr = r.score.trim();
          const valNum = Number(valStr);
          if (!valStr || Number.isNaN(valNum) || valNum < 0 || valNum > maxNum) {
            return {
              error: `Score for "${r.subject.trim()}" (${opts.label}) must be between 0 and ${opts.maxScore}.`,
            };
          }
          parts.push(`${valStr}/${opts.maxScore}`);
        }
        if (opts.useGrade) {
          const gradeStr = r.grade.trim();
          if (!gradeStr) {
            return {
              error: `Please enter a grade for "${r.subject.trim()}" (${opts.label}).`,
            };
          }
          parts.push(`Grade ${gradeStr} (Top: ${opts.maxGrade})`);
        }
        formatted.push({
          subject: r.subject.trim(),
          score: parts.join(" · "),
        });
      }
      return { subjects: formatted };
    };

    const secResult = formatAndValidateSubjects(secSubjects, {
      useScore: secUseSubjectScore,
      maxScore: secMaxSubjectScore.trim(),
      useGrade: secUseSubjectGrade,
      maxGrade: secMaxSubjectGrade.trim(),
      label: "secondary school",
    });
    if (secResult.error || !secResult.subjects) {
      setError(secResult.error || "Check your secondary school subjects: each needs a name and a score or grade.");
      return;
    }

    let graduationPayload:
      | {
          degreeName: string;
          institutionName: string;
          graduationYear: string;
          overallCriteria: string;
          overallScore: string;
          subjectScoring: {
            useScore: boolean;
            maxScore?: string;
            useGrade: boolean;
            maxGrade?: string;
          };
          subjects: { subject: string; score: string }[];
          transcript: TranscriptDoc;
        }
      | undefined;

    if (includeGraduation) {
      if (!gradOverallCriteria) {
        setError(
          "Please choose the overall scoring criteria for your graduation record.",
        );
        return;
      }
      if (!gradSubjectsReady) {
        setError(
          "Please select Score and/or Grade for graduation subjects and specify the highest value possible.",
        );
        return;
      }
      if (!gradTranscript) {
        const msg =
          "Please upload your graduation transcript / marksheet (max 5 MB).";
        setGradTranscriptError(msg);
        setError(msg);
        return;
      }
      const gradResult = formatAndValidateSubjects(gradSubjects, {
        useScore: gradUseSubjectScore,
        maxScore: gradMaxSubjectScore.trim(),
        useGrade: gradUseSubjectGrade,
        maxGrade: gradMaxSubjectGrade.trim(),
        label: "graduation",
      });
      if (gradResult.error || !gradResult.subjects) {
        setError(gradResult.error || "Check your graduation subjects: each needs a name and a score or grade.");
        return;
      }
      graduationPayload = {
        degreeName: gradDegreeName,
        institutionName: gradInstitutionName,
        graduationYear: gradYear,
        overallCriteria: gradOverallCriteria,
        overallScore: formatOverallScoreValue(
          gradOverallCriteria,
          gradOverallScore,
        ),
        subjectScoring: {
          useScore: gradUseSubjectScore,
          maxScore: gradUseSubjectScore
            ? gradMaxSubjectScore.trim()
            : undefined,
          useGrade: gradUseSubjectGrade,
          maxGrade: gradUseSubjectGrade
            ? gradMaxSubjectGrade.trim()
            : undefined,
        },
        subjects: gradResult.subjects,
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
            phone: `${phoneCheck.dialCode} ${phoneCheck.formatted}`,
            photoUrl: studentPhotoUrl,
          },
          interestedCourses,
          secondarySchool: {
            institutionName: secInstitutionName,
            passingYear: secPassingYear,
            overallCriteria: secOverallCriteria,
            overallScore: formatOverallScoreValue(
              secOverallCriteria,
              secOverallScore,
            ),
            subjectScoring: {
              useScore: secUseSubjectScore,
              maxScore: secUseSubjectScore
                ? secMaxSubjectScore.trim()
                : undefined,
              useGrade: secUseSubjectGrade,
              maxGrade: secUseSubjectGrade
                ? secMaxSubjectGrade.trim()
                : undefined,
            },
            subjects: secResult.subjects,
            transcript: secTranscript,
          },
          graduation: graduationPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to submit student profile.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setProfile(data.profile);
      showSnackbar(
        profile?.reviewRequired
          ? "Application re-submitted for A2A verification."
          : "Student profile submitted for A2A verification.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-6 py-10">
        <div className="ui-section p-8 text-sm text-slate-500">
          Loading student profile...
        </div>
      </div>
    );
  }

  if (profile && !profile.reviewRequired) {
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

    const offerCount = referrals.filter((r) => r.status === "OFFERED").length;
    const historyEntries: AppliedHistoryEntry[] = (() => {
      const rawHist = profile.appliedPreferences?.history;
      if (Array.isArray(rawHist) && rawHist.length > 0) return rawHist;
      if (
        profile.appliedPreferences?.appliedAt &&
        Array.isArray(profile.appliedPreferences?.mappings) &&
        profile.appliedPreferences.mappings.length > 0
      ) {
        return [
          {
            appliedAt: profile.appliedPreferences.appliedAt,
            mappings: profile.appliedPreferences.mappings,
          },
        ];
      }
      return [];
    })();

    const referralsByInstitute = (() => {
      const map = new Map<
        number,
        {
          instituteId: number;
          instituteName: string;
          instituteCode: string;
          items: StudentReferralItem[];
        }
      >();
      for (const ref of pagedReferrals) {
        const group = map.get(ref.instituteId);
        if (group) {
          group.items.push(ref);
        } else {
          map.set(ref.instituteId, {
            instituteId: ref.instituteId,
            instituteName: ref.instituteName,
            instituteCode: ref.instituteCode,
            items: [ref],
          });
        }
      }
      return Array.from(map.values());
    })();

    const sidebarItems: {
      id: StudentTab;
      label: string;
      badge?: number;
      highlight?: boolean;
      icon: React.ReactNode;
    }[] = [
      {
        id: "EXPLORE",
        label: "Explore & Apply",
        badge: draftMappings.length > 0 ? draftMappings.length : undefined,
        icon: (
          <svg aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-4 w-4"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.35-4.35" />
          </svg>
        ),
      },
      {
        id: "EDIT_PROFILE",
        label: "Edit Profile",
        badge:
          certifications.length + extracurriculars.length > 0
            ? certifications.length + extracurriculars.length
            : undefined,
        icon: (
          <svg aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-4 w-4"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        ),
      },
      {
        id: "HISTORY",
        label: "Preferences History",
        badge: historyEntries.length > 0 ? historyEntries.length : undefined,
        icon: (
          <svg aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-4 w-4"
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15 15" />
          </svg>
        ),
      },
      {
        id: "REFERRALS",
        label: "Referrals & Offers",
        badge: referrals.length,
        highlight: offerCount > 0,
        icon: (
          <svg aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-4 w-4"
          >
            <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
          </svg>
        ),
      },
    ];

    return (
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row lg:overflow-hidden">
        {/* Full-Height Left Sidebar */}
        <h1 className="sr-only">Student portal workspace</h1>
      <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:h-full lg:w-72 lg:border-b-0 lg:border-r ui-sidebar">
          <div className="flex items-center gap-3 border-b border-slate-100 p-5">
            <PublishProfileDetails
              heading="Applicant information"
              name={profile.fullName}
              photoUrl={
                profile.photoUrl
                  ? /^https:\/\/res\.cloudinary\.com\/.+\/gcec\/student\//i.test(
                      profile.photoUrl,
                    )
                      ? `/api/a2a/document?url=${encodeURIComponent(profile.photoUrl)}`
                      : profile.photoUrl
                  : null
              }
              status={statusLabel}
              rows={[
                ["Applicant ID", profile.applicantId],
                ["Email", profile.email],
              ]}
            />
            {profile.photoUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={
                  /^https:\/\/res\.cloudinary\.com\/.+\/gcec\/student\//i.test(
                      profile.photoUrl,
                    )
                      ? `/api/a2a/document?url=${encodeURIComponent(profile.photoUrl)}`
                      : profile.photoUrl
                }
                alt=""
                className="h-14 w-14 shrink-0 rounded-sm border border-slate-200 object-cover"
              />
            )}
            <h2 className="font-display min-w-0 text-lg font-semibold leading-snug text-slate-900">
              {profile.fullName}
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto">
            <nav
              aria-label="Student Portal Navigation"
              className="flex gap-1.5 overflow-x-auto lg:flex-col lg:gap-0 lg:divide-y lg:divide-slate-200 dark:divide-white/10"
            >
              {sidebarItems.map((item) => {
                const subItems =
                  item.id === "EXPLORE"
                    ? [
                        {
                          id: "EXPLORE" as const,
                          label: "Explore Institutes",
                        },
                        {
                          id: "APPLY" as const,
                          label: "Apply & Preferences",
                        },
                      ]
                    : [];
                const hasSubs = subItems.length > 0;
                const isExpanded = Boolean(expandedMenus[item.id]);

                return (
                  <div key={item.id} className="shrink-0 lg:w-full">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setActiveTab(item.id);
                        if (hasSubs) {
                          setExpandedMenus((prev) =>
                            prev[item.id] ? {} : { [item.id]: true },
                          );
                        } else {
                          setExpandedMenus({});
                        }
                      }}
                      className={`flex shrink-0 items-center justify-between gap-2 px-5 py-3.5 text-left text-[0.95rem] font-semibold transition-colors lg:w-full ${
                        activeTab === item.id
                          ? "bg-blue-50 text-blue-800"
                          : "text-slate-700 hover:bg-slate-50 hover:text-brand"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={
                            activeTab === item.id
                              ? "text-blue-700"
                              : "text-slate-400"
                          }
                        >
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        {hasSubs && (
                          <svg aria-hidden="true"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            className={`h-3.5 w-3.5 transition-transform duration-300 ease-out ${
                              isExpanded ? "rotate-90" : ""
                            } ${
                              activeTab === item.id
                                ? "text-blue-700"
                                : "text-slate-400"
                            }`}
                          >
                            <path
                              fillRule="evenodd"
                              d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                              clipRule="evenodd"
                            />
                          </svg>
                        )}
                        {typeof item.badge === "number" && (
                          <span
                            className={`min-w-6 text-right text-sm tabular-nums ${
                              item.highlight
                                ? "font-bold text-purple-700"
                                : activeTab === item.id
                                  ? "text-blue-800"
                                  : "text-slate-500"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </span>
                    </button>

                    {hasSubs && (
                      <div
                        aria-hidden={!isExpanded}
                        className={`hidden overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-out lg:grid ${
                          isExpanded
                            ? "grid-rows-[1fr] opacity-100"
                            : "pointer-events-none grid-rows-[0fr] opacity-0"
                        }`}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <div
                            className={`ui-submenu ml-12 py-1.5 pr-3 transition-transform duration-300 ease-out ${
                              isExpanded ? "translate-y-0" : "-translate-y-1"
                            }`}
                          >
                            {subItems.map((sub) => (
                              <button
                                key={sub.id}
                                type="button"
                                tabIndex={isExpanded ? 0 : -1}
                                onClick={() => {
                                  setError(null);
                                  setActiveTab("EXPLORE");
                                  setExploreSubTab(sub.id);
                                }}
                                className={`flex w-full items-center py-1.5 text-left text-sm underline-offset-4 transition-colors ${
                                  activeTab === "EXPLORE" &&
                                  exploreSubTab === sub.id
                                    ? "font-semibold text-blue-800 underline decoration-2"
                                    : "text-slate-600 hover:underline"
                                }`}
                              >
                                {sub.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="mt-auto shrink-0 border-t border-slate-200 px-5 py-4">
          <p className="text-xs text-slate-500">Applicant ID</p>
          <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
            {profile.applicantId}
          </p>
        </div>
      </aside>
      <SidebarToggle />

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 bg-slate-50/70 p-4 lg:overflow-y-auto lg:p-6 dark:bg-canvas">
          <div className="w-full space-y-5">
            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}

            {offerCount > 0 && activeTab !== "REFERRALS" && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-200 bg-purple-50 px-5 py-4 text-xs">
                <div>
                  <p className="font-bold text-purple-900">
                    You have {offerCount} pending Admission Offer
                    {offerCount === 1 ? "" : "s"}!
                  </p>
                  <p className="mt-0.5 text-purple-800">
                    Review and accept your offer in Referrals &amp; Offers or
                    from the notification bell in the top-right header.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("REFERRALS")}
                  className="rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  View Offer{offerCount === 1 ? "" : "s"}
                </button>
              </div>
            )}

            {/* TAB 1: EXPLORE & APPLY */}
            {activeTab === "EXPLORE" && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-2xs dark:border-slate-800 dark:bg-shell">
                  <div>
                    <h3 className="text-sm font-bold text-brand dark:text-slate-100">
                      {exploreSubTab === "EXPLORE"
                        ? "Explore Validated Institutes"
                        : "Build & Apply Preferences"}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {exploreSubTab === "EXPLORE"
                        ? "Browse institutes by course and location in grid or list view."
                        : "Shortlist institute, course, and scholarship mappings and submit your preferences."}
                    </p>
                  </div>
                  <div
                    role="tablist"
                    aria-label="Explore and Apply Subsections"
                    className="ui-tabs inline-flex flex-wrap"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={exploreSubTab === "EXPLORE"}
                      onClick={() => setExploreSubTab("EXPLORE")}
                      className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                        exploreSubTab === "EXPLORE"
                          ? "bg-brand text-white shadow-2xs dark:bg-blue-600"
                          : "text-slate-600 hover:text-brand dark:text-slate-300"
                      }`}
                    >
                      Explore
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={exploreSubTab === "APPLY"}
                      onClick={() => setExploreSubTab("APPLY")}
                      className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                        exploreSubTab === "APPLY"
                          ? "bg-brand text-white shadow-2xs dark:bg-blue-600"
                          : "text-slate-600 hover:text-brand dark:text-slate-300"
                      }`}
                    >
                      Apply
                      {draftMappings.length > 0
                        ? ` (${draftMappings.length})`
                        : ""}
                    </button>
                  </div>
                </div>

                {exploreSubTab === "EXPLORE" ? (
                  <StudentExploreInstitutes />
                ) : !profile.isValidated ? (
                  <div className="ui-section ui-section-warn p-6">
                    <h3 className="text-sm font-bold text-brand">
                      Profile Validation In Progress
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Your academic credentials are under review by A2A. Once
                      approved, you will unlock Institute, Course, and
                      Scholarship discovery here to build your preference list
                      and apply.
                    </p>
                  </div>
                ) : applicationStatus === "ACCEPTED" ? (
                  <div className="ui-section p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-brand">
                          Applied Preferences (Locked)
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Your preferences are locked because you have accepted
                          an admission offer.
                        </p>
                      </div>
                      {profile.appliedPreferences?.appliedAt && (
                        <span className="rounded-sm bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                          Applied on{" "}
                          {new Date(
                            profile.appliedPreferences.appliedAt,
                          ).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    {draftMappings.length === 0 ? (
                      <p className="mt-4 text-xs text-slate-400">
                        No preferences recorded.
                      </p>
                    ) : (
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
                        {draftMappings.map((m) => (
                          <div
                            key={m.key}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                          >
                            <p className="font-bold text-brand">
                              {m.instituteName}{" "}
                              <span className="font-mono text-xs font-normal text-slate-500">
                                ({m.instituteCode})
                              </span>
                            </p>
                            <p className="mt-1 font-semibold text-blue-800">
                              {m.courseTitle}{" "}
                              <span className="font-mono text-xs text-slate-500">
                                ({m.courseCode})
                              </span>
                            </p>
                            <p className="mt-1 text-xs font-medium text-amber-800">
                              {m.scholarshipTitle
                                ? `${m.scholarshipTitle} (${m.scholarshipPercentage}%)`
                                : "Merit Seat (No Scholarship)"}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
          (() => {
            const hasApplied = Boolean(profile.appliedPreferences?.appliedAt);

            return (
              <div className="grid gap-6 lg:grid-cols-3">
                {/* Hierarchical Search & Discovery Panel */}
                <div className="space-y-4 ui-section p-6 lg:col-span-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-brand">
                        Explore &amp; Build Application Preferences
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Start by Institute, Course, or Scholarship to drill down
                        into valid combinations and add complete mappings to
                        your list.
                      </p>
                    </div>
                    {(selectedInst ||
                      selectedCourseGroup ||
                      selectedCourseRow ||
                      selectedScholarship) && (
                      <button
                        type="button"
                        onClick={resetHierarchy}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Start Over
                      </button>
                    )}
                  </div>

                  {/* Entry Mode Tabs */}
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        {
                          id: "BY_INSTITUTE",
                          label: "By Institute",
                          hint: "Institute → Course → Scholarship",
                        },
                        {
                          id: "BY_COURSE",
                          label: "By Course",
                          hint: "Course → Institute → Scholarship",
                        },
                        {
                          id: "BY_SCHOLARSHIP",
                          label: "By Scholarship",
                          hint: "Scholarship → Course + Institute",
                        },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => switchSearchMode(tab.id)}
                        className={`rounded-xl px-3.5 py-2 text-left transition-colors ${
                          searchMode === tab.id
                            ? "bg-brand text-white"
                            : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <span className="block text-xs font-bold">
                          {tab.label}
                        </span>
                        <span
                          className={`block text-xs ${
                            searchMode === tab.id
                              ? "text-slate-300"
                              : "text-slate-500"
                          }`}
                        >
                          {tab.hint}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Breadcrumb Trail */}
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
                    {searchMode === "BY_INSTITUTE" && (
                      <>
                        <button
                          type="button"
                          onClick={resetHierarchy}
                          className={`font-semibold ${
                            !selectedInst
                              ? "text-brand"
                              : "text-blue-700 hover:underline"
                          }`}
                        >
                          1. Select Institute
                        </button>
                        {selectedInst && (
                          <>
                            <span className="text-slate-400">→</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCourseRow(null);
                                setSearchQuery("");
                                setDiscoverPage(1);
                              }}
                              className={`font-semibold ${
                                !selectedCourseRow
                                  ? "text-brand"
                                  : "text-blue-700 hover:underline"
                              }`}
                            >
                              2. {selectedInst.name} Courses
                            </button>
                          </>
                        )}
                        {selectedCourseRow && (
                          <>
                            <span className="text-slate-400">→</span>
                            <span className="font-bold text-brand">
                              3. Scholarships for {selectedCourseRow.courseCode}
                            </span>
                          </>
                        )}
                      </>
                    )}

                    {searchMode === "BY_COURSE" && (
                      <>
                        <button
                          type="button"
                          onClick={resetHierarchy}
                          className={`font-semibold ${
                            !selectedCourseGroup
                              ? "text-brand"
                              : "text-blue-700 hover:underline"
                          }`}
                        >
                          1. Select Course
                        </button>
                        {selectedCourseGroup && (
                          <>
                            <span className="text-slate-400">→</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCourseRow(null);
                                setSearchQuery("");
                                setDiscoverPage(1);
                              }}
                              className={`font-semibold ${
                                !selectedCourseRow
                                  ? "text-brand"
                                  : "text-blue-700 hover:underline"
                              }`}
                            >
                              2. Institutes Offering {selectedCourseGroup.code}
                            </button>
                          </>
                        )}
                        {selectedCourseRow && (
                          <>
                            <span className="text-slate-400">→</span>
                            <span className="font-bold text-brand">
                              3. Scholarships at{" "}
                              {selectedCourseRow.instituteCode}
                            </span>
                          </>
                        )}
                      </>
                    )}

                    {searchMode === "BY_SCHOLARSHIP" && (
                      <>
                        <button
                          type="button"
                          onClick={resetHierarchy}
                          className={`font-semibold ${
                            !selectedScholarship
                              ? "text-brand"
                              : "text-blue-700 hover:underline"
                          }`}
                        >
                          1. Select Scholarship
                        </button>
                        {selectedScholarship && (
                          <>
                            <span className="text-slate-400">→</span>
                            <span className="font-bold text-brand">
                              2. Eligible Courses &amp; Institutes for{" "}
                              {selectedScholarship.title}
                            </span>
                          </>
                        )}
                      </>
                    )}
                  </div>

                  {/* Step Search Bar */}
                  <input aria-label={
                      searchMode === "BY_INSTITUTE"
                        ? !selectedInst
                          ? "Search validated institutes..."
                          : !selectedCourseRow
                            ? `Search courses at ${selectedInst.name}...`
                            : "Search matching scholarships..."
                        : searchMode === "BY_COURSE"
                          ? !selectedCourseGroup
                            ? "Search courses..."
                            : !selectedCourseRow
                              ? `Search institutes offering ${selectedCourseGroup.name}...`
                              : "Search matching scholarships..."
                          : !selectedScholarship
                            ? "Search published scholarships..."
                            : "Search eligible course or institute pairs..."
                    }
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setDiscoverPage(1);
                    }}
                    placeholder={
                      searchMode === "BY_INSTITUTE"
                        ? !selectedInst
                          ? "Search validated institutes..."
                          : !selectedCourseRow
                            ? `Search courses at ${selectedInst.name}...`
                            : "Search matching scholarships..."
                        : searchMode === "BY_COURSE"
                          ? !selectedCourseGroup
                            ? "Search courses..."
                            : !selectedCourseRow
                              ? `Search institutes offering ${selectedCourseGroup.name}...`
                              : "Search matching scholarships..."
                          : !selectedScholarship
                            ? "Search published scholarships..."
                            : "Search eligible course or institute pairs..."
                    }
                    className="w-full rounded-lg border border-blue-300/90 bg-blue-50/40 px-3.5 py-2 text-xs font-medium text-slate-900 shadow-2xs transition-colors placeholder:text-slate-500 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-900"
                  />

                  {discoverError && (
                    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      {discoverError}
                    </p>
                  )}

                  {discoverLoading &&
                  discoverInstitutes.length === 0 &&
                  discoverInstituteCourses.length === 0 &&
                  discoverCourseGroups.length === 0 &&
                  discoverScholarships.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      Loading institutes, courses, and scholarships...
                    </p>
                  ) : (
                    <>
                    <div className="max-h-[32rem] space-y-2.5 overflow-y-auto pr-1 text-xs">
                      {/* PATH A: BY INSTITUTE */}
                      {searchMode === "BY_INSTITUTE" && !selectedInst && (
                        <>
                          {discoverInstitutes.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-slate-400">
                              No validated institutes match your search.
                            </p>
                          ) : (
                            discoverInstitutes.map((inst) => {
                              const instCourseCount =
                                inst.activeCourseCount ?? 0;
                              return (
                                <button
                                  key={inst.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedInst(inst);
                                    setSelectedCourseRow(null);
                                    setSearchQuery("");
                                    setDiscoverPage(1);
                                  }}
                                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-900/50"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-bold text-brand dark:text-slate-100">
                                      {inst.name}{" "}
                                      <span className="font-mono text-xs font-normal text-slate-500">
                                        ({inst.instituteCode})
                                      </span>
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                      {inst.city}, {inst.country} ·{" "}
                                      {instCourseCount} active course
                                      {instCourseCount === 1 ? "" : "s"}
                                    </p>
                                  </div>
                                  <span className="shrink-0 text-xs font-semibold text-blue-700">
                                    View Courses →
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </>
                      )}

                      {searchMode === "BY_INSTITUTE" &&
                        selectedInst &&
                        !selectedCourseRow && (
                          <>
                            {discoverInstituteCourses.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-slate-400">
                                No active courses found for {selectedInst.name}.
                              </p>
                            ) : (
                              discoverInstituteCourses.map((c) => {
                                const schCount =
                                  c.matchingScholarshipCount ?? 0;
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCourseRow(c);
                                      setSearchQuery("");
                                      setDiscoverPage(1);
                                    }}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-900/50"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-bold text-brand dark:text-slate-100">
                                        {c.title}{" "}
                                        <span className="font-mono text-xs font-normal text-slate-500">
                                          ({c.courseCode})
                                        </span>
                                      </p>
                                      <p className="mt-0.5 text-xs text-slate-500">
                                        {schCount} matching scholarship
                                        {schCount === 1 ? "" : "s"} (+ Merit Seat
                                        option)
                                      </p>
                                    </div>
                                    <span className="shrink-0 text-xs font-semibold text-blue-700">
                                      View Scholarships →
                                    </span>
                                  </button>
                                );
                              })
                            )}
                          </>
                        )}

                      {/* PATH B: BY COURSE */}
                      {searchMode === "BY_COURSE" && !selectedCourseGroup && (
                        <>
                          {discoverCourseGroups.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-slate-400">
                              No active courses offered by validated institutes
                              match your search.
                            </p>
                          ) : (
                            discoverCourseGroups.map((g) => (
                              <button
                                key={g.groupKey}
                                type="button"
                                onClick={() => {
                                  setSelectedCourseGroup(g);
                                  setSelectedCourseRow(null);
                                  setSearchQuery("");
                                  setDiscoverPage(1);
                                }}
                                className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-900/50"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-bold text-brand dark:text-slate-100">
                                    {g.name}{" "}
                                    <span className="font-mono text-xs font-normal text-slate-500">
                                      ({g.code})
                                    </span>
                                  </p>
                                  <p className="mt-0.5 text-xs text-slate-500">
                                    Offered by {g.instituteCount} institute
                                    {g.instituteCount === 1 ? "" : "s"}
                                  </p>
                                </div>
                                <span className="shrink-0 text-xs font-semibold text-blue-700">
                                  View Institutes →
                                </span>
                              </button>
                            ))
                          )}
                        </>
                      )}

                      {searchMode === "BY_COURSE" &&
                        selectedCourseGroup &&
                        !selectedCourseRow && (
                          <>
                            {discoverInstituteCourses.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-slate-400">
                                No institutes match your search for{" "}
                                {selectedCourseGroup.name}.
                              </p>
                            ) : (
                              discoverInstituteCourses.map((r) => {
                                const schCount =
                                  r.matchingScholarshipCount ?? 0;
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCourseRow(r);
                                      setSearchQuery("");
                                      setDiscoverPage(1);
                                    }}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-900/50"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-bold text-brand dark:text-slate-100">
                                        {r.instituteName}{" "}
                                        <span className="font-mono text-xs font-normal text-slate-500">
                                          ({r.instituteCode})
                                        </span>
                                      </p>
                                      <p className="mt-0.5 text-xs text-slate-500">
                                        {r.title} ({r.courseCode}) · {schCount}{" "}
                                        matching scholarship
                                        {schCount === 1 ? "" : "s"}
                                      </p>
                                    </div>
                                    <span className="shrink-0 text-xs font-semibold text-blue-700">
                                      View Scholarships →
                                    </span>
                                  </button>
                                );
                              })
                            )}
                          </>
                        )}

                      {/* STEP 3 FOR BOTH BY_INSTITUTE & BY_COURSE */}
                      {(searchMode === "BY_INSTITUTE" ||
                        searchMode === "BY_COURSE") &&
                        selectedCourseRow && (
                          <>
                            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs dark:border-blue-900/60 dark:bg-blue-950/40">
                              <p className="text-xs font-bold text-blue-700 dark:text-blue-300">
                                Selected Combination
                              </p>
                              <p className="mt-0.5 font-bold text-brand dark:text-slate-100">
                                {selectedCourseRow.instituteName} (
                                {selectedCourseRow.instituteCode}) —{" "}
                                {selectedCourseRow.title} (
                                {selectedCourseRow.courseCode})
                              </p>
                            </div>

                            {discoverScholarships.map((sch) => {
                              const key = `${selectedCourseRow.instituteId}:${selectedCourseRow.id}:${sch.id}`;
                              const added = draftMappings.some(
                                (m) => m.key === key,
                              );
                              return (
                                <div
                                  key={sch.id}
                                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-bold text-brand dark:text-slate-100">
                                        {sch.title}
                                      </span>
                                      <span className="rounded-sm bg-brand px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                                        {sch.percentage}% Coverage
                                      </span>
                                    </div>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                      Adds {selectedCourseRow.instituteName} +{" "}
                                      {selectedCourseRow.title} + {sch.title}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleMappingInList(
                                        selectedCourseRow,
                                        sch,
                                      )
                                    }
                                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                      added
                                        ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                                        : "bg-brand text-white hover:bg-brand-hover"
                                    }`}
                                  >
                                    {added ? "Added ✓" : "Add to List"}
                                  </button>
                                </div>
                              );
                            })}

                            {/* Always allow adding a Merit Seat (No Scholarship) mapping */}
                            {(() => {
                              const meritKey = `${selectedCourseRow.instituteId}:${selectedCourseRow.id}:0`;
                              const meritAdded = draftMappings.some(
                                (m) => m.key === meritKey,
                              );
                              return (
                                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                                  <div className="min-w-0">
                                    <p className="font-bold text-brand dark:text-slate-100">
                                      Merit Seat (No Scholarship)
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                      Apply for {selectedCourseRow.title} at{" "}
                                      {selectedCourseRow.instituteName} without
                                      a scholarship scheme.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleMappingInList(
                                        selectedCourseRow,
                                        null,
                                      )
                                    }
                                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                      meritAdded
                                        ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                                        : "bg-brand text-white hover:bg-brand-hover"
                                    }`}
                                  >
                                    {meritAdded ? "Added ✓" : "Add to List"}
                                  </button>
                                </div>
                              );
                            })()}
                          </>
                        )}

                      {/* PATH C: BY SCHOLARSHIP */}
                      {searchMode === "BY_SCHOLARSHIP" &&
                        !selectedScholarship && (
                          <>
                            {discoverScholarships.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-slate-400">
                                No published scholarships match your search.
                              </p>
                            ) : (
                              discoverScholarships.map((sch) => {
                                const pairCount = sch.eligiblePairCount ?? 0;
                                return (
                                  <button
                                    key={sch.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedScholarship(sch);
                                      setSearchQuery("");
                                      setDiscoverPage(1);
                                    }}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-900/50"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-brand dark:text-slate-100">
                                          {sch.title}
                                        </span>
                                        <span className="rounded-sm bg-brand px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                                          {sch.percentage}% Coverage
                                        </span>
                                      </div>
                                      <p className="mt-0.5 text-xs text-slate-500">
                                        {pairCount} eligible Course + Institute
                                        combination{pairCount === 1 ? "" : "s"}
                                      </p>
                                    </div>
                                    <span className="shrink-0 text-xs font-semibold text-blue-700">
                                      View Courses &amp; Institutes →
                                    </span>
                                  </button>
                                );
                              })
                            )}
                          </>
                        )}

                      {searchMode === "BY_SCHOLARSHIP" &&
                        selectedScholarship && (
                          <>
                            {discoverInstituteCourses.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-slate-400">
                                No eligible Course + Institute combinations
                                found for {selectedScholarship.title}.
                              </p>
                            ) : (
                              discoverInstituteCourses.map((c) => {
                                const key = `${c.instituteId}:${c.id}:${selectedScholarship.id}`;
                                const added = draftMappings.some(
                                  (m) => m.key === key,
                                );
                                return (
                                  <div
                                    key={key}
                                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-bold text-brand dark:text-slate-100">
                                        {c.title}{" "}
                                        <span className="font-mono text-xs font-normal text-slate-500">
                                          ({c.courseCode})
                                        </span>
                                      </p>
                                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                                        {c.instituteName} ({c.instituteCode}) ·{" "}
                                        <span className="font-semibold text-amber-800 dark:text-amber-300">
                                          {selectedScholarship.title} (
                                          {selectedScholarship.percentage}%)
                                        </span>
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleMappingInList(
                                          c,
                                          selectedScholarship,
                                        )
                                      }
                                      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                        added
                                          ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                                          : "bg-brand text-white hover:bg-brand-hover"
                                      }`}
                                    >
                                      {added ? "Added ✓" : "Add to List"}
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </>
                        )}
                    </div>

                    <DataListPagination
                      pagination={discoverPagination}
                      onPageChange={setDiscoverPage}
                      onPageSizeChange={(size) => {
                        setDiscoverPageSize(size);
                        setDiscoverPage(1);
                      }}
                      loading={discoverLoading}
                    />
                    </>
                  )}
                </div>

                {/* My Application List */}
                <div className="flex flex-col ui-section p-6">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-base font-bold text-brand">
                      My Application List ({draftMappings.length})
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Complete Institute + Course + Scholarship selections ready
                      to submit.
                    </p>
                    {profile.appliedPreferences?.appliedAt && (
                      <p className="mt-1.5 text-xs font-semibold text-emerald-700">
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

                  <div className="mt-4 flex-1 space-y-2.5 text-xs">
                    {draftMappings.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-slate-400">
                        No complete mappings added yet. Use the selector on the
                        left to pick an Institute, Course, and Scholarship.
                      </p>
                    ) : (
                      draftMappings.map((m) => (
                        <div
                          key={m.key}
                          className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="truncate font-bold text-brand">
                              {m.instituteName}{" "}
                              <span className="font-mono text-xs font-normal text-slate-500">
                                ({m.instituteCode})
                              </span>
                            </p>
                            <p className="truncate font-semibold text-blue-800">
                              {m.courseTitle}{" "}
                              <span className="font-mono text-xs text-slate-500">
                                ({m.courseCode})
                              </span>
                            </p>
                            <span className="inline-block rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                              {m.scholarshipTitle
                                ? `${m.scholarshipTitle} (${m.scholarshipPercentage}%)`
                                : "Merit Seat (No Scholarship)"}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${m.courseTitle} at ${m.instituteName}`}
                            onClick={() =>
                              setPendingConfirm({
                                title: "Remove Application Preference",
                                itemName: `${m.courseTitle} at ${m.instituteName}`,
                                confirmLabel: "Remove",
                                onConfirm: () =>
                                  setDraftMappings((prev) =>
                                    prev.filter((item) => item.key !== m.key),
                                  ),
                              })
                            }
                            className="shrink-0 rounded px-1.5 py-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            ×
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={savingPreferences || draftMappings.length === 0}
                    onClick={handleApplyPreferences}
                    className="mt-6 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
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
              </>
            )}

            {/* TAB 2: EDIT PROFILE (Courses of Interest, Certifications & Extracurriculars) */}
            {activeTab === "EDIT_PROFILE" && (() => {
              const isProfileFrozen =
                referrals.length > 0 ||
                applicationStatus === "REFERRED" ||
                applicationStatus === "OFFERED" ||
                applicationStatus === "ACCEPTED";
              return (
              <div className="space-y-6">
                <div className="ui-section p-6">
                  <h3 className="text-base font-bold text-brand">
                    Edit Profile — Courses of Interest, Certifications &amp;
                    Extracurriculars
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Update your preferred courses (1 to 5), verified
                    certifications, and extracurricular achievements. Saved
                    certifications appear inside the Merit Credentials box of
                    your A2A full profile report.
                  </p>

                  {isProfileFrozen && (
                    <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                      <p className="font-bold text-amber-800">
                        Profile Frozen · Already Referred
                      </p>
                      <p className="mt-1 leading-relaxed">
                        Your profile and course preferences are locked because
                        you have already been referred to an institute. You can
                        still view your saved details below.
                      </p>
                    </div>
                  )}

                  {extrasMsg && (
                    <p className="mt-3 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                      {extrasMsg}
                    </p>
                  )}

                  {/* Courses of Interest (1 to 5) */}
                  <div className="mt-5 space-y-3 border-t border-slate-100 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-brand">
                          Courses of Interest (Required · 1 to 5)
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-500">
                          A2A officers use these courses to match you with
                          eligible institutes and scholarships.
                        </p>
                      </div>
                      <span className="rounded-sm border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-800">
                        {interestedCourses.length} / 5 selected
                      </span>
                    </div>

                    {interestedCourses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {interestedCourses.map((c) => (
                          <span
                            key={`ep-sel-${c.masterCourseId}`}
                            className="inline-flex items-center gap-1.5 rounded-sm bg-brand px-3 py-1 text-xs font-semibold text-white"
                          >
                            {c.title}
                            {!isProfileFrozen && (
                              <button
                                aria-label="Remove course of interest"
                                type="button"
                                onClick={() => {
                                  setInterestedCourses((prev) =>
                                    prev.filter(
                                      (item) =>
                                        item.masterCourseId !== c.masterCourseId,
                                    ),
                                  );
                                  setExtrasError(null);
                                }}
                                className="rounded-full text-amber-300 hover:text-white"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    <input aria-label="Search courses"
                      type="search"
                      disabled={isProfileFrozen}
                      value={courseInterestQuery}
                      onChange={(e) => setCourseInterestQuery(e.target.value)}
                      placeholder="Search courses (e.g. Computer Science, Business, Chemistry)..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                    />

                    <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
                      {masterCourseOptions
                        .filter((mc) => {
                          const q = courseInterestQuery.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            mc.name.toLowerCase().includes(q) ||
                            mc.code.toLowerCase().includes(q) ||
                            mc.level.toLowerCase().includes(q)
                          );
                        })
                        .map((mc) => {
                          const selected = interestedCourses.some(
                            (i) => i.masterCourseId === mc.id,
                          );
                          const disabled =
                            isProfileFrozen ||
                            (!selected && interestedCourses.length >= 5);
                          return (
                            <label
                              key={`ep-mc-${mc.id}`}
                              className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                                selected
                                  ? "border-brand bg-blue-50/80 text-brand"
                                  : disabled
                                    ? "cursor-not-allowed border-slate-200 bg-slate-100/70 text-slate-400"
                                    : "cursor-pointer border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                disabled={disabled}
                                onChange={() => {
                                  if (isProfileFrozen) return;
                                  setInterestedCourses((prev) => {
                                    if (selected) {
                                      return prev.filter(
                                        (i) => i.masterCourseId !== mc.id,
                                      );
                                    }
                                    if (prev.length >= 5) return prev;
                                    return [
                                      ...prev,
                                      {
                                        masterCourseId: mc.id,
                                        code: mc.code,
                                        title: mc.name,
                                      },
                                    ];
                                  });
                                  setExtrasError(null);
                                }}
                                className="mt-0.5 accent-brand"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block font-semibold leading-snug">
                                  {mc.name}
                                </span>
                                <span className="font-mono text-xs text-slate-500">
                                  {mc.code} · {mc.level}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  </div>

                  {/* Certifications */}
                  <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
                    <h4 className="text-xs font-bold text-amber-700">
                      Certifications ({certifications.length})
                    </h4>

                    {certifications.length > 0 && (
                      <div className="space-y-2 text-xs">
                        {certifications.map((cert) => (
                          <div
                            key={cert.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                          >
                            <div>
                              <p className="font-bold text-brand">
                                {cert.title}
                              </p>
                              <p className="text-xs text-slate-600">
                                {cert.issuer}
                                {cert.year ? ` · ${cert.year}` : ""}
                                {cert.document?.name
                                  ? ` · File: ${cert.document.name}`
                                  : ""}
                              </p>
                            </div>
                            {!isProfileFrozen && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingConfirm({
                                    title: "Remove Certification",
                                    itemName: cert.title,
                                    confirmLabel: "Remove Certification",
                                    onConfirm: () =>
                                      setCertifications((prev) =>
                                        prev.filter((c) => c.id !== cert.id),
                                      ),
                                  })
                                }
                                className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <p className="text-xs font-bold text-slate-600">
                        Add Certification
                      </p>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <input aria-label="Certification title"
                          type="text"
                          disabled={isProfileFrozen}
                          value={newCertTitle}
                          onChange={(e) => setNewCertTitle(e.target.value)}
                          placeholder="Certification Title (e.g. AWS Cloud Practitioner)"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400 sm:col-span-1"
                        />
                        <input aria-label="Issuing organization"
                          type="text"
                          disabled={isProfileFrozen}
                          value={newCertIssuer}
                          onChange={(e) => setNewCertIssuer(e.target.value)}
                          placeholder="Issuing Organization (e.g. Coursera / IEEE)"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                        />
                        <input aria-label="Year"
                          type="text"
                          disabled={isProfileFrozen}
                          value={newCertYear}
                          onChange={(e) => setNewCertYear(e.target.value)}
                          placeholder="Year (e.g. 2025)"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex-1 min-w-[220px]">
                          <input
                            type="file"
                            accept=".pdf,image/jpeg,image/png,image/webp"
                            onChange={uploadCertificateFile}
                            disabled={isProfileFrozen || uploadingCert}
                            className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50"
                          />
                          {uploadingCert && (
                            <p className="mt-1 text-xs text-blue-700">
                              Uploading certificate...
                            </p>
                          )}
                          {certUploadError && (
                            <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                              {certUploadError}
                            </p>
                          )}
                          {newCertDoc && (
                            <p className="mt-1 text-xs font-semibold text-emerald-700">
                              Attached: {newCertDoc.name}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isProfileFrozen || uploadingCert}
                          onClick={handleAddCertification}
                          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-brand hover:bg-slate-100 disabled:opacity-50"
                        >
                          + Add Certification
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Extracurriculars */}
                  <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
                    <h4 className="text-xs font-bold text-blue-700">
                      Extracurricular Activities ({extracurriculars.length})
                    </h4>

                    {extracurriculars.length > 0 && (
                      <div className="space-y-2 text-xs">
                        {extracurriculars.map((ext) => (
                          <div
                            key={ext.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                          >
                            <div>
                              <p className="font-bold text-brand">
                                {ext.activity}
                              </p>
                              {(ext.roleOrAchievement || ext.year) && (
                                <p className="text-xs text-slate-600">
                                  {[ext.roleOrAchievement, ext.year]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              )}
                            </div>
                            {!isProfileFrozen && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingConfirm({
                                    title: "Remove Extracurricular Activity",
                                    itemName: ext.activity,
                                    confirmLabel: "Remove Activity",
                                    onConfirm: () =>
                                      setExtracurriculars((prev) =>
                                        prev.filter((e) => e.id !== ext.id),
                                      ),
                                  })
                                }
                                className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <p className="text-xs font-bold text-slate-600">
                        Add Extracurricular Activity
                      </p>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <input aria-label="Activity or club"
                          type="text"
                          disabled={isProfileFrozen}
                          value={newExtraActivity}
                          onChange={(e) => setNewExtraActivity(e.target.value)}
                          placeholder="Activity / Club (e.g. Robotics Society)"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                        />
                        <input aria-label="Role or achievement"
                          type="text"
                          disabled={isProfileFrozen}
                          value={newExtraRole}
                          onChange={(e) => setNewExtraRole(e.target.value)}
                          placeholder="Role / Achievement (e.g. Team Lead, 1st Place)"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                        />
                        <div className="flex gap-2">
                          <input aria-label="Year"
                            type="text"
                            disabled={isProfileFrozen}
                            value={newExtraYear}
                            onChange={(e) => setNewExtraYear(e.target.value)}
                            placeholder="Year"
                            className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                          />
                          <button
                            type="button"
                            disabled={isProfileFrozen}
                            onClick={handleAddExtracurricular}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-brand hover:bg-slate-100 disabled:opacity-50"
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col items-end gap-2 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={isProfileFrozen || savingExtras || uploadingCert}
                      onClick={handleSaveProfileExtras}
                      className="rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                    >
                      {isProfileFrozen
                        ? "Profile Frozen"
                        : savingExtras
                          ? "Saving..."
                          : "Save Profile Updates"}
                    </button>
                    {extrasError && (
                      <p role="alert" className="w-full rounded-lg bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
                        {extrasError}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              );
            })()}

            {/* TAB 3: PREFERENCES HISTORY */}
            {activeTab === "HISTORY" && (
              <DataListShell>
                <div className="ui-head flex flex-wrap items-center gap-3">
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      Applied Preferences History ({historyPagination.total})
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Chronological record of the Institute, Course, and
                      Scholarship preferences you have submitted.
                    </p>
                  </div>
                  <DataListSearchInput
                    value={historySearch}
                    onChange={(next) => {
                      setHistorySearch(next);
                      setHistoryPage(1);
                    }}
                    placeholder="Search institutes, courses, scholarships..."
                  />
                </div>

                {pagedHistoryEntries.length === 0 ? (
                  <DataListEmpty
                    message={
                      !debouncedHistorySearch.trim()
                        ? "No applied preferences history yet. Use Explore & Apply to submit your first preferences."
                        : "No submitted preferences match your search."
                    }
                  />
                ) : (
                  <div className="mt-5 space-y-6">
                    {pagedHistoryEntries.map((entry, idx) => (
                        <div key={`${entry.appliedAt}-${idx}`} className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-brand dark:text-slate-200">
                              {idx === 0 && historyPagination.page === 1
                                ? "Latest Applied Preferences"
                                : `Submission #${Math.max(
                                    1,
                                    historyPagination.total -
                                      ((historyPagination.page - 1) *
                                        historyPagination.pageSize +
                                        idx),
                                  )}`}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {new Date(entry.appliedAt).toLocaleString()}
                            </span>
                          </div>

                          <DataListContainer minWidthClass="min-w-[680px]">
                            <DataListHeader columnsClass="grid-cols-[minmax(180px,1.8fr)_minmax(180px,1.8fr)_minmax(160px,1.5fr)_120px]">
                              <DataListHeaderCell label="Institute" sortable />
                              <DataListHeaderCell label="Course" sortable />
                              <DataListHeaderCell label="Scholarship" sortable />
                              <DataListHeaderCell label="Status" sortable />
                            </DataListHeader>
                            <DataListBody>
                              {entry.mappings.map((m) => (
                                <DataListRow
                                  key={m.key}
                                  columnsClass="grid-cols-[minmax(180px,1.8fr)_minmax(180px,1.8fr)_minmax(160px,1.5fr)_120px]"
                                >
                                  <DataListCell
                                    primary={m.instituteName}
                                    secondary={m.instituteCode}
                                  />
                                  <DataListCell
                                    primary={m.courseTitle}
                                    secondary={m.courseCode}
                                  />
                                  <DataListCell
                                    primary={
                                      m.scholarshipTitle || "Merit Seat"
                                    }
                                    secondary={
                                      m.scholarshipPercentage != null
                                        ? `${m.scholarshipPercentage}% tuition waiver`
                                        : "No scholarship attached"
                                    }
                                  />
                                  <div>
                                    <DataListStatusBadge
                                      tone="success"
                                      label={
                                        idx === 0 &&
                                        historyPagination.page === 1
                                          ? "Active"
                                          : "Archived"
                                      }
                                    />
                                  </div>
                                </DataListRow>
                              ))}
                            </DataListBody>
                          </DataListContainer>
                        </div>
                    ))}
                  </div>
                )}

                <DataListPagination
                  pagination={historyPagination}
                  onPageChange={setHistoryPage}
                  onPageSizeChange={(size) => {
                    setHistoryPageSize(size);
                    setHistoryPage(1);
                  }}
                  pageSizeOptions={[5, 10, 25]}
                  loading={historyFetching}
                />
              </DataListShell>
            )}

            {/* TAB 4: REFERRALS & OFFERS (Separate per Institute) */}
            {activeTab === "REFERRALS" && (
              <div className="space-y-4">
                <DataListShell>
                  <div className="ui-head flex flex-wrap items-center gap-3">
                    <div>
                      <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                        Referrals &amp; Admission Offers ({referralPagination.total})
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Institute-by-institute view of referrals sent by A2A and
                        admission offers extended to you.
                      </p>
                    </div>
                    <DataListSearchInput
                      value={referralSearch}
                      onChange={(next) => {
                        setReferralSearch(next);
                        setReferralPage(1);
                      }}
                      placeholder="Search institutes, scholarships, status..."
                    />
                  </div>
                </DataListShell>

                {referralsByInstitute.length === 0 ? (
                  <DataListShell>
                    <DataListEmpty
                      message={
                        !debouncedReferralSearch.trim()
                          ? "No institute referrals received yet."
                          : "No referrals match your search."
                      }
                    />
                  </DataListShell>
                ) : (
                  referralsByInstitute.map((group) => (
                    <DataListShell key={group.instituteId}>
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-base font-bold text-brand dark:text-slate-100">
                            {group.instituteName}
                          </h4>
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {group.instituteCode}
                          </p>
                        </div>
                        <DataListStatusBadge
                          tone="info"
                          label={`${group.items.length} referral${group.items.length === 1 ? "" : "s"}`}
                        />
                      </div>

                      <DataListContainer minWidthClass="min-w-[740px]">
                        <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(180px,1.8fr)_130px_220px]">
                          <DataListHeaderCell label="Scholarship" sortable />
                          <DataListHeaderCell label="Timeline" sortable />
                          <DataListHeaderCell label="Status" sortable />
                          <DataListHeaderCell label="Action" alignRight />
                        </DataListHeader>

                        <DataListBody>
                          {group.items.map((ref) => (
                            <DataListRow
                              key={ref.id}
                              columnsClass="grid-cols-[minmax(190px,2fr)_minmax(180px,1.8fr)_130px_220px]"
                            >
                              <DataListCell
                                primary={
                                  ref.scholarshipTitle || "Merit Seat Referral"
                                }
                                secondary={`${
                                  ref.courseTitle
                                    ? `${ref.courseTitle} · `
                                    : ""
                                }${
                                  ref.scholarshipPercentage != null
                                    ? `${ref.scholarshipPercentage}% tuition waiver`
                                    : "Standard merit admission"
                                }`}
                              />
                              <DataListCell
                                primary={
                                  ref.referredAt
                                    ? `Referred ${new Date(ref.referredAt).toLocaleDateString()}`
                                    : "Referred by A2A"
                                }
                                secondary={
                                  ref.acceptedAt
                                    ? `Accepted ${new Date(ref.acceptedAt).toLocaleDateString()}`
                                    : ref.offeredAt
                                      ? `Offered ${new Date(ref.offeredAt).toLocaleDateString()}`
                                      : "Awaiting institute offer"
                                }
                              />
                              <div>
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
                                  label={
                                    ref.status === "DECLINED"
                                      ? "Rejected"
                                      : ref.status
                                  }
                                />
                              </div>
                              <div className="flex justify-end gap-2">
                                {ref.status === "OFFERED" ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={
                                        acceptingReferralId === ref.id ||
                                        rejectingReferralId === ref.id
                                      }
                                      onClick={() =>
                                        setPendingConfirm({
                                          title: "Reject Admission Offer",
                                          itemName: `the admission offer from ${ref.instituteName}`,
                                          confirmLabel: "Reject Offer",
                                          onConfirm: () =>
                                            void handleRejectOffer(ref.id),
                                        })
                                      }
                                      className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/50"
                                    >
                                      {rejectingReferralId === ref.id
                                        ? "Rejecting..."
                                        : "Reject Offer"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        acceptingReferralId === ref.id ||
                                        rejectingReferralId === ref.id
                                      }
                                      onClick={() => handleAcceptOffer(ref.id)}
                                      className="rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                                    >
                                      {acceptingReferralId === ref.id
                                        ? "Accepting..."
                                        : "Accept Offer"}
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-xs text-slate-400">
                                    —
                                  </span>
                                )}
                              </div>
                            </DataListRow>
                          ))}
                        </DataListBody>
                      </DataListContainer>
                    </DataListShell>
                  ))
                )}

                <DataListShell className="py-3">
                  <DataListPagination
                    pagination={referralPagination}
                    onPageChange={setReferralPage}
                    onPageSizeChange={(size) => {
                      setReferralPageSize(size);
                      setReferralPage(1);
                    }}
                    loading={referralFetching}
                    className="mt-0 border-t-0 pt-0"
                  />
                </DataListShell>
              </div>
            )}
          </div>
        </div>
        <ConfirmDeleteModal
          open={pendingConfirm !== null}
          title={pendingConfirm?.title || "Confirm Removal"}
          itemName={pendingConfirm?.itemName || ""}
          confirmLabel={pendingConfirm?.confirmLabel || "Remove"}
          onCancel={() => setPendingConfirm(null)}
          onConfirm={() => {
            pendingConfirm?.onConfirm();
            setPendingConfirm(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-3.5 py-6 sm:px-6 sm:py-10">
      <form
        noValidate
        onSubmit={handleSubmit}
        className="space-y-6 ui-section p-4 sm:p-8"
      >
      <div className="border-b border-slate-100 pb-4">
        <span
          className={`rounded-md px-2.5 py-1 text-xs font-bold ${
            profile?.reviewRequired
              ? "bg-amber-100 text-amber-900"
              : "bg-blue-50 text-blue-800"
          }`}
        >
          {profile?.reviewRequired
            ? "Re-Application Required"
            : "Student Sign-Up Registration Form"}
        </span>
        <h2 className="font-display mt-2 text-xl font-semibold text-brand">
          {profile?.reviewRequired
            ? "Re-Submit Personal & Academic Details"
            : "Complete Personal & Academic Details"}
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {profile?.reviewRequired
            ? "Your previous submission was marked for review. Please address the reviewer comment below and re-submit the form."
            : "Submit your personal details, secondary school scores with opted subjects (plus graduation details if applicable), and your report card/transcript (max 5 MB each)."}
        </p>
      </div>

      {profile?.reviewRequired && profile.reviewComment && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs text-amber-950">
          <p className="font-bold text-amber-800">
            Reviewer Comment for Re-Application
          </p>
          <p className="mt-1.5 whitespace-pre-line leading-relaxed">
            {profile.reviewComment}
          </p>
        </div>
      )}

      {/* Section 1: Personal */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-brand">
          1. Personal Information
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="field-studentonboardingform-3606" className="block text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <input id="field-studentonboardingform-3606"
              type="text"
              required
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (error) setError(null);
                scheduleValidation("fullName");
              }}
              placeholder="As on passport / national ID"
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                fieldErrors.fullName
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600"
              }`}
            />
            {fieldErrors.fullName && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {fieldErrors.fullName}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="field-studentonboardingform-3632" className="block text-xs font-semibold text-slate-700">
              Date of Birth
            </label>
            <input id="field-studentonboardingform-3632"
              type="date"
              required
              value={dateOfBirth}
              onChange={(e) => {
                setDateOfBirth(e.target.value);
                if (error) setError(null);
                scheduleValidation("dateOfBirth");
              }}
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                fieldErrors.dateOfBirth
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600"
              }`}
            />
            {fieldErrors.dateOfBirth && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {fieldErrors.dateOfBirth}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="field-studentonboardingform-3657" className="block text-xs font-semibold text-slate-700">
              Country / Nationality
            </label>
            <select id="field-studentonboardingform-3657"
              required
              value={nationality}
              onChange={(e) => {
                const next = e.target.value;
                setNationality(next);
                setPhone((prev) => formatPhoneDigitsForCountry(prev, next));
                setFieldError("nationality", undefined);
                if (error) setError(null);
                scheduleValidation("nationality");
                scheduleValidation("phone");
              }}
              className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none ${
                fieldErrors.nationality
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600"
              }`}
            >
              <option value="">Select country</option>
              {SEEDED_LOCATIONS.map((country) => (
                <option key={country.code} value={country.name}>
                  {country.name} ({country.dialCode})
                </option>
              ))}
            </select>
            {fieldErrors.nationality && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {fieldErrors.nationality}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="field-studentonboardingform-3692" className="block text-xs font-semibold text-slate-700">
              Passport / National ID Number
            </label>
            <input id="field-studentonboardingform-3692"
              type="text"
              required
              value={passportNo}
              onChange={(e) => {
                setPassportNo(e.target.value);
                if (error) setError(null);
                scheduleValidation("passportNo");
              }}
              placeholder="e.g. NP-8842109"
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                fieldErrors.passportNo
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600"
              }`}
            />
            {fieldErrors.passportNo && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {fieldErrors.passportNo}
              </p>
            )}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="field-studentonboardingform-3718" className="block text-xs font-semibold text-slate-700">
              Contact Phone Number
            </label>
            <div
              className={`mt-1 flex overflow-hidden rounded-lg border focus-within:border-blue-600 ${
                fieldErrors.phone
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300"
              }`}
            >
              <span className="flex min-w-[74px] shrink-0 items-center justify-center border-r border-slate-200 bg-slate-100 px-3 text-sm font-semibold text-slate-700">
                {phoneDialCode || "Code"}
              </span>
              <input id="field-studentonboardingform-3718"
                type="tel"
                required
                disabled={!nationality}
                value={phone}
                onChange={(e) => {
                  setPhone(
                    formatPhoneDigitsForCountry(e.target.value, nationality),
                  );
                  if (error) setError(null);
                  scheduleValidation("phone");
                }}
                placeholder={
                  nationality
                    ? getPhoneRuleForCountry(nationality).placeholder
                    : "Select country first to auto-fill code"
                }
                className="w-full px-3 py-2 text-sm focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
            {fieldErrors.phone ? (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {fieldErrors.phone}
              </p>
            ) : (
              nationality &&
              phoneDialCode && (() => {
                const rule = getPhoneRuleForCountry(nationality);
                const digitLabel =
                  rule.minDigits === rule.maxDigits
                    ? `${rule.minDigits} digits`
                    : `${rule.minDigits}–${rule.maxDigits} digits`;
                return (
                  <p className="mt-1 text-xs text-slate-500">
                    Country code{" "}
                    <strong className="text-slate-700">{phoneDialCode}</strong>{" "}
                    auto-applied for {nationality} ({digitLabel}, e.g.{" "}
                    {rule.placeholder}).
                  </p>
                );
              })()
            )}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="field-studentonboardingform-3775" className="block text-xs font-semibold text-slate-700">
              Student Photograph (Required · JPG / PNG / WEBP, max 5 MB)
            </label>
            <div
              className={`mt-1.5 flex flex-wrap items-center gap-4 rounded-xl border bg-slate-50/70 p-3.5 ${
                fieldErrors.photoUrl
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-200"
              }`}
            >
              {studentPhotoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={
                    /^https:\/\/res\.cloudinary\.com\/.+\/gcec\/student\//i.test(
                      studentPhotoUrl,
                    )
                      ? `/api/a2a/document?url=${encodeURIComponent(studentPhotoUrl)}`
                      : studentPhotoUrl
                  }
                  alt="Student preview"
                  className="h-16 w-16 shrink-0 rounded-full border border-slate-300 object-cover shadow-2xs"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-400">
                  No Photo
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <input id="field-studentonboardingform-3775"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleStudentPhotoSelect}
                  disabled={uploadingPhoto}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                />
                {uploadingPhoto && (
                  <p className="text-xs font-medium text-blue-700">
                    Uploading photo...
                  </p>
                )}
                {studentPhotoUrl && !uploadingPhoto && (
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-semibold text-emerald-700">
                      Photo uploaded
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          title: "Remove Student Photo",
                          itemName: "your uploaded profile photo",
                          confirmLabel: "Remove Photo",
                          onConfirm: () => {
                            const urlToDelete = studentPhotoUrl;
                            setStudentPhotoUrl("");
                            void deleteUploadedImages([urlToDelete]);
                          },
                        })
                      }
                      className="font-semibold text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </div>
            {fieldErrors.photoUrl && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {fieldErrors.photoUrl}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Section 2: Secondary School Information (Shown by Default) */}
      <div className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-brand">
              2. Secondary School Information
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Required academic record from your high school / secondary board.
            </p>
          </div>
          <span className="rounded-sm bg-blue-50 px-2.5 py-0.5 text-xs font-bold uppercase text-blue-800 border border-blue-200">
            Default Qualification
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="field-studentonboardingform-3870" className="block text-xs font-semibold text-slate-700">
              Secondary School Name
            </label>
            <input id="field-studentonboardingform-3870"
              type="text"
              required
              value={secInstitutionName}
              onChange={(e) => setSecInstitutionName(e.target.value)}
              placeholder="School / Board attended"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="field-studentonboardingform-3883" className="block text-xs font-semibold text-slate-700">
              Passing Year
            </label>
            <input id="field-studentonboardingform-3883"
              type="text"
              required
              value={secPassingYear}
              onChange={(e) => setSecPassingYear(e.target.value)}
              placeholder="e.g. 2024"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="field-studentonboardingform-3896" className="block text-xs font-semibold text-slate-700">
              Overall Scoring Criteria
            </label>
            <select id="field-studentonboardingform-3896"
              required
              value={secOverallCriteria}
              onChange={(e) => {
                const nextCriteria = e.target.value as OverallCriteria;
                setSecOverallCriteria(nextCriteria);
                setSecOverallScoreError(null);
                const max = getOverallCriteriaMax(nextCriteria);
                if (max !== null && secOverallScore.trim()) {
                  const cleaned = sanitizeDecimalInput(secOverallScore);
                  if (cleaned === "" || (Number.isFinite(Number(cleaned)) && Number(cleaned) > max)) {
                    setSecOverallScore("");
                  } else if (cleaned !== secOverallScore) {
                    setSecOverallScore(cleaned);
                  }
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              <option value="">Choose scoring criteria first</option>
              {OVERALL_CRITERIA_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="field-studentonboardingform-3927" className="block text-xs font-semibold text-slate-700">
              Overall Score
            </label>
            <input id="field-studentonboardingform-3927"
              type="text"
              inputMode={
                getOverallCriteriaMax(secOverallCriteria) !== null
                  ? "decimal"
                  : "text"
              }
              required
              disabled={!secOverallCriteria}
              value={secOverallScore}
              onChange={(e) => {
                const max = getOverallCriteriaMax(secOverallCriteria);
                if (max !== null) {
                  const cleaned = sanitizeDecimalInput(e.target.value);
                  if (cleaned !== "" && Number(cleaned) > max) {
                    setSecOverallScoreError(
                      `Maximum allowed score for this criteria is ${max}.`,
                    );
                    return;
                  }
                  setSecOverallScoreError(null);
                  setSecOverallScore(cleaned);
                } else {
                  setSecOverallScoreError(null);
                  setSecOverallScore(e.target.value);
                }
              }}
              placeholder={getOverallPlaceholder(secOverallCriteria)}
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none disabled:bg-slate-50 disabled:text-slate-400 ${
                secOverallScoreError
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600"
              }`}
            />
            {secOverallScoreError && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {secOverallScoreError}
              </p>
            )}
          </div>
        </div>

        {/* Secondary School Subject Scoring Config (applies once to all subjects) */}
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
          <div>
            <p className="text-xs font-bold text-brand">
              Subject Scoring Format (applies to all secondary subjects)
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Choose whether your subjects use a numeric Score, a Grade, or both,
              and set the highest value possible once.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={secUseSubjectScore}
                onChange={(e) => setSecUseSubjectScore(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              Score
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={secUseSubjectGrade}
                onChange={(e) => setSecUseSubjectGrade(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              Grade
            </label>
          </div>

          {(secUseSubjectScore || secUseSubjectGrade) && (
            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              {secUseSubjectScore && (
                <div>
                  <label htmlFor="field-studentonboardingform-4009" className="block text-xs font-semibold text-slate-700">
                    Highest Score Possible
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input id="field-studentonboardingform-4009"
                      type="text"
                      inputMode="decimal"
                      required
                      value={secMaxSubjectScore}
                      onChange={(e) => {
                        const cleaned = sanitizeDecimalInput(e.target.value);
                        setSecMaxSubjectScore(cleaned);
                        const newMax = Number(cleaned);
                        if (cleaned && Number.isFinite(newMax) && newMax > 0) {
                          setSecSubjects((prev) =>
                            prev.map((row) =>
                              row.score && Number(row.score) > newMax
                                ? { ...row, score: String(newMax) }
                                : row,
                            ),
                          );
                          setSecSubjectScoreErrorByIdx({});
                        }
                      }}
                      placeholder="e.g. 100"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {MAX_SCORE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setSecMaxSubjectScore(preset);
                          const newMax = Number(preset);
                          if (Number.isFinite(newMax) && newMax > 0) {
                            setSecSubjects((prev) =>
                              prev.map((row) =>
                                row.score && Number(row.score) > newMax
                                  ? { ...row, score: String(newMax) }
                                  : row,
                              ),
                            );
                            setSecSubjectScoreErrorByIdx({});
                          }
                        }}
                        className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                          secMaxSubjectScore === preset
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {secUseSubjectGrade && (
                <div>
                  <label htmlFor="field-studentonboardingform-4071" className="block text-xs font-semibold text-slate-700">
                    Highest Grade Possible
                  </label>
                  <select id="field-studentonboardingform-4071"
                    required
                    value={secMaxSubjectGrade}
                    onChange={(e) => {
                      const nextScale = e.target.value;
                      setSecMaxSubjectGrade(nextScale);
                      const allowed = new Set(
                        SUBJECT_GRADE_OPTIONS_BY_SCALE[nextScale] ?? [],
                      );
                      setSecSubjects((prev) =>
                        prev.map((row) =>
                          row.grade && !allowed.has(row.grade)
                            ? { ...row, grade: "" }
                            : row,
                        ),
                      );
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">Select highest grade</option>
                    {HIGHEST_GRADE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Secondary School Opted Subjects & Scores */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Opted Subjects &amp; Scores
            </label>
            <button
              type="button"
              disabled={!secSubjectsReady}
              onClick={() =>
                setSecSubjects((prev) => [
                  ...prev,
                  { subject: "", score: "", grade: "" },
                ])
              }
              className="text-xs font-bold text-blue-700 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              + Add Subject
            </button>
          </div>

          {!secSubjectsReady && (
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Select Score and/or Grade above and set the highest value possible
              to unlock subject entry.
            </p>
          )}

          <div className="space-y-2">
            {secSubjects.map((row, idx) => (
              <div key={idx} className="flex flex-wrap gap-2 sm:flex-nowrap">
                <input aria-label="Subject name"
                  type="text"
                  required
                  disabled={!secSubjectsReady}
                  value={row.subject}
                  onChange={(e) =>
                    updateSubjectRow("SECONDARY", idx, "subject", e.target.value)
                  }
                  placeholder="Subject (e.g. Mathematics)"
                  className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50 disabled:text-slate-400 sm:min-w-[160px] sm:flex-1"
                />
                {secUseSubjectScore && (
                  <div className="flex flex-col">
                    <div
                      className={`flex items-center overflow-hidden rounded-lg border bg-white ${
                        secSubjectScoreErrorByIdx[idx]
                          ? "border-red-500 ring-1 ring-red-500/30"
                          : "border-slate-300"
                      }`}
                    >
                      <input                         type="text"
                        inputMode="decimal"
                        required
                        disabled={!secSubjectsReady}
                        value={row.score}
                        onChange={(e) => {
                          const cleaned = sanitizeDecimalInput(e.target.value);
                          const maxNum = Number(secMaxSubjectScore);
                          if (
                            cleaned !== "" &&
                            Number.isFinite(maxNum) &&
                            maxNum > 0 &&
                            Number(cleaned) > maxNum
                          ) {
                            setSecSubjectScoreErrorByIdx((prev) => ({
                              ...prev,
                              [idx]: `Max ${maxNum}`,
                            }));
                            return;
                          }
                          setSecSubjectScoreErrorByIdx((prev) => {
                            if (!prev[idx]) return prev;
                            const next = { ...prev };
                            delete next[idx];
                            return next;
                          });
                          updateSubjectRow("SECONDARY", idx, "score", cleaned);
                        }}
                        aria-label="Subject score"
                                placeholder="Score"
                        className="w-24 px-2.5 py-2 text-xs focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                      />
                      <span className="border-l border-slate-200 bg-slate-100 px-2 py-2 text-xs font-semibold text-slate-600">
                        / {secMaxSubjectScore || "?"}
                      </span>
                    </div>
                    {secSubjectScoreErrorByIdx[idx] && (
                      <span className="mt-0.5 text-xs font-medium text-red-600">
                        Cannot exceed {secMaxSubjectScore}
                      </span>
                    )}
                  </div>
                )}
                {secUseSubjectGrade && (
                  <select
                    required
                    disabled={!secSubjectsReady}
                    value={row.grade}
                    onChange={(e) =>
                      updateSubjectRow("SECONDARY", idx, "grade", e.target.value)
                    }
                    className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-blue-600 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                  >
                    <option value="">Select grade</option>
                    {getSubjectGradeOptions(secMaxSubjectGrade, row.grade).map(
                      (g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ),
                    )}
                  </select>
                )}
                {secSubjects.length > 1 && (
                  <button
                    aria-label={`Remove secondary subject ${idx + 1}`}
                    type="button"
                    onClick={() =>
                      setPendingConfirm({
                        title: "Remove Subject Row",
                        itemName:
                          row.subject.trim() || `Secondary Subject ${idx + 1}`,
                        confirmLabel: "Remove Subject",
                        onConfirm: () =>
                          setSecSubjects((prev) =>
                            prev.filter((_, i) => i !== idx),
                          ),
                      })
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
          <label htmlFor="field-studentonboardingform-4247" className="block text-xs font-semibold text-slate-700">
            Secondary School Report Card / Transcript (PDF, JPG, PNG — max 5 MB)
          </label>
          <input id="field-studentonboardingform-4247"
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
          {secTranscriptError && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600">
              {secTranscriptError}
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
            <h3 className="text-sm font-bold text-brand">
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
            onClick={() => {
              if (includeGraduation) {
                setPendingConfirm({
                  title: "Remove Graduation Section",
                  itemName: "your graduation academic information",
                  confirmLabel: "Remove Section",
                  onConfirm: () => setIncludeGraduation(false),
                });
              } else {
                setIncludeGraduation(true);
              }
            }}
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
                <label htmlFor="field-studentonboardingform-4319" className="block text-xs font-semibold text-slate-700">
                  Degree / Program Name
                </label>
                <input id="field-studentonboardingform-4319"
                  type="text"
                  required
                  value={gradDegreeName}
                  onChange={(e) => setGradDegreeName(e.target.value)}
                  placeholder="e.g. B.Tech in Computer Science"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="field-studentonboardingform-4332" className="block text-xs font-semibold text-slate-700">
                  University / College Name
                </label>
                <input id="field-studentonboardingform-4332"
                  type="text"
                  required
                  value={gradInstitutionName}
                  onChange={(e) => setGradInstitutionName(e.target.value)}
                  placeholder="University / College attended"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="field-studentonboardingform-4345" className="block text-xs font-semibold text-slate-700">
                  Graduation Year
                </label>
                <input id="field-studentonboardingform-4345"
                  type="text"
                  required
                  value={gradYear}
                  onChange={(e) => setGradYear(e.target.value)}
                  placeholder="e.g. 2026"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="field-studentonboardingform-4358" className="block text-xs font-semibold text-slate-700">
                  Overall Scoring Criteria
                </label>
                <select id="field-studentonboardingform-4358"
                  required
                  value={gradOverallCriteria}
                  onChange={(e) => {
                    const nextCriteria = e.target.value as OverallCriteria;
                    setGradOverallCriteria(nextCriteria);
                    setGradOverallScoreError(null);
                    const max = getOverallCriteriaMax(nextCriteria);
                    if (max !== null && gradOverallScore.trim()) {
                      const cleaned = sanitizeDecimalInput(gradOverallScore);
                      if (
                        cleaned === "" ||
                        (Number.isFinite(Number(cleaned)) &&
                          Number(cleaned) > max)
                      ) {
                        setGradOverallScore("");
                      } else if (cleaned !== gradOverallScore) {
                        setGradOverallScore(cleaned);
                      }
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Choose scoring criteria first</option>
                  {OVERALL_CRITERIA_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="field-studentonboardingform-4393" className="block text-xs font-semibold text-slate-700">
                  Overall Score
                </label>
                <input id="field-studentonboardingform-4393"
                  type="text"
                  inputMode={
                    getOverallCriteriaMax(gradOverallCriteria) !== null
                      ? "decimal"
                      : "text"
                  }
                  required
                  disabled={!gradOverallCriteria}
                  value={gradOverallScore}
                  onChange={(e) => {
                    const max = getOverallCriteriaMax(gradOverallCriteria);
                    if (max !== null) {
                      const cleaned = sanitizeDecimalInput(e.target.value);
                      if (cleaned !== "" && Number(cleaned) > max) {
                        setGradOverallScoreError(
                          `Maximum allowed score for this criteria is ${max}.`,
                        );
                        return;
                      }
                      setGradOverallScoreError(null);
                      setGradOverallScore(cleaned);
                    } else {
                      setGradOverallScoreError(null);
                      setGradOverallScore(e.target.value);
                    }
                  }}
                  placeholder={getOverallPlaceholder(gradOverallCriteria)}
                  className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 ${
                    gradOverallScoreError
                      ? "border-red-500 ring-1 ring-red-500/30"
                      : "border-slate-300 focus:border-blue-600"
                  }`}
                />
                {gradOverallScoreError && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                    {gradOverallScoreError}
                  </p>
                )}
              </div>
            </div>

            {/* Graduation Subject Scoring Config (applies once to all subjects) */}
            <div className="space-y-3 rounded-xl border border-blue-200 bg-white p-4">
              <div>
                <p className="text-xs font-bold text-brand">
                  Subject Scoring Format (applies to all graduation subjects)
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Choose whether your subjects use a numeric Score, a Grade, or
                  both, and set the highest value possible once.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={gradUseSubjectScore}
                    onChange={(e) => setGradUseSubjectScore(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  Score
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={gradUseSubjectGrade}
                    onChange={(e) => setGradUseSubjectGrade(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  Grade
                </label>
              </div>

              {(gradUseSubjectScore || gradUseSubjectGrade) && (
                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                  {gradUseSubjectScore && (
                    <div>
                      <label htmlFor="field-studentonboardingform-4475" className="block text-xs font-semibold text-slate-700">
                        Highest Score Possible
                      </label>
                      <input id="field-studentonboardingform-4475"
                        type="text"
                        inputMode="decimal"
                        required
                        value={gradMaxSubjectScore}
                        onChange={(e) => {
                          const cleaned = sanitizeDecimalInput(e.target.value);
                          setGradMaxSubjectScore(cleaned);
                          const newMax = Number(cleaned);
                          if (cleaned && Number.isFinite(newMax) && newMax > 0) {
                            setGradSubjects((prev) =>
                              prev.map((row) =>
                                row.score && Number(row.score) > newMax
                                  ? { ...row, score: String(newMax) }
                                  : row,
                              ),
                            );
                            setGradSubjectScoreErrorByIdx({});
                          }
                        }}
                        placeholder="e.g. 100"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {MAX_SCORE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setGradMaxSubjectScore(preset);
                              const newMax = Number(preset);
                              if (Number.isFinite(newMax) && newMax > 0) {
                                setGradSubjects((prev) =>
                                  prev.map((row) =>
                                    row.score && Number(row.score) > newMax
                                      ? { ...row, score: String(newMax) }
                                      : row,
                                  ),
                                );
                                setGradSubjectScoreErrorByIdx({});
                              }
                            }}
                            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                              gradMaxSubjectScore === preset
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {gradUseSubjectGrade && (
                    <div>
                      <label htmlFor="field-studentonboardingform-4535" className="block text-xs font-semibold text-slate-700">
                        Highest Grade Possible
                      </label>
                      <select id="field-studentonboardingform-4535"
                        required
                        value={gradMaxSubjectGrade}
                        onChange={(e) => {
                          const nextScale = e.target.value;
                          setGradMaxSubjectGrade(nextScale);
                          const allowed = new Set(
                            SUBJECT_GRADE_OPTIONS_BY_SCALE[nextScale] ?? [],
                          );
                          setGradSubjects((prev) =>
                            prev.map((row) =>
                              row.grade && !allowed.has(row.grade)
                                ? { ...row, grade: "" }
                                : row,
                            ),
                          );
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                      >
                        <option value="">Select highest grade</option>
                        {HIGHEST_GRADE_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Graduation Opted Subjects & Scores */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Graduation Subjects &amp; Scores
                </label>
                <button
                  type="button"
                  disabled={!gradSubjectsReady}
                  onClick={() =>
                    setGradSubjects((prev) => [
                      ...prev,
                      { subject: "", score: "", grade: "" },
                    ])
                  }
                  className="text-xs font-bold text-blue-700 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                >
                  + Add Subject
                </button>
              </div>

              {!gradSubjectsReady && (
                <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-500">
                  Select Score and/or Grade above and set the highest value
                  possible to unlock subject entry.
                </p>
              )}

              <div className="space-y-2">
                {gradSubjects.map((row, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap gap-2 sm:flex-nowrap"
                  >
                    <input aria-label="Subject name"
                      type="text"
                      required
                      disabled={!gradSubjectsReady}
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
                      className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400 sm:min-w-[160px] sm:flex-1"
                    />
                    {gradUseSubjectScore && (
                      <div className="flex flex-col">
                        <div
                          className={`flex items-center overflow-hidden rounded-lg border bg-white ${
                            gradSubjectScoreErrorByIdx[idx]
                              ? "border-red-500 ring-1 ring-red-500/30"
                              : "border-slate-300"
                          }`}
                        >
                          <input                             type="text"
                            inputMode="decimal"
                            required
                            disabled={!gradSubjectsReady}
                            value={row.score}
                            onChange={(e) => {
                              const cleaned = sanitizeDecimalInput(
                                e.target.value,
                              );
                              const maxNum = Number(gradMaxSubjectScore);
                              if (
                                cleaned !== "" &&
                                Number.isFinite(maxNum) &&
                                maxNum > 0 &&
                                Number(cleaned) > maxNum
                              ) {
                                setGradSubjectScoreErrorByIdx((prev) => ({
                                  ...prev,
                                  [idx]: `Max ${maxNum}`,
                                }));
                                return;
                              }
                              setGradSubjectScoreErrorByIdx((prev) => {
                                if (!prev[idx]) return prev;
                                const next = { ...prev };
                                delete next[idx];
                                return next;
                              });
                              updateSubjectRow(
                                "GRADUATION",
                                idx,
                                "score",
                                cleaned,
                              );
                            }}
                            aria-label="Subject score"
                                placeholder="Score"
                            className="w-24 px-2.5 py-2 text-xs focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                          />
                          <span className="border-l border-slate-200 bg-slate-100 px-2 py-2 text-xs font-semibold text-slate-600">
                            / {gradMaxSubjectScore || "?"}
                          </span>
                        </div>
                        {gradSubjectScoreErrorByIdx[idx] && (
                          <span className="mt-0.5 text-xs font-medium text-red-600">
                            Cannot exceed {gradMaxSubjectScore}
                          </span>
                        )}
                      </div>
                    )}
                    {gradUseSubjectGrade && (
                      <select
                        required
                        disabled={!gradSubjectsReady}
                        value={row.grade}
                        onChange={(e) =>
                          updateSubjectRow(
                            "GRADUATION",
                            idx,
                            "grade",
                            e.target.value,
                          )
                        }
                        className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-blue-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                      >
                        <option value="">Select grade</option>
                        {getSubjectGradeOptions(
                          gradMaxSubjectGrade,
                          row.grade,
                        ).map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    )}
                    {gradSubjects.length > 1 && (
                      <button
                        aria-label={`Remove graduation subject ${idx + 1}`}
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            title: "Remove Subject Row",
                            itemName:
                              row.subject.trim() ||
                              `Graduation Subject ${idx + 1}`,
                            confirmLabel: "Remove Subject",
                            onConfirm: () =>
                              setGradSubjects((prev) =>
                                prev.filter((_, i) => i !== idx),
                              ),
                          })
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
              <label htmlFor="field-studentonboardingform-4733" className="block text-xs font-semibold text-slate-700">
                Graduation Transcript / Marksheet (PDF, JPG, PNG — max 5 MB)
              </label>
              <input id="field-studentonboardingform-4733"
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
              {gradTranscriptError && (
                <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                  {gradTranscriptError}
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

      {/* Courses of Interest (Up to 5) */}
      <div className="space-y-3 border-t border-slate-100 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-brand">
              Courses of Interest (Required · 1 to 5)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Select at least 1 and up to 5 courses so A2A officers can quickly
              match you to relevant institutes and scholarships.
            </p>
          </div>
          <span className="rounded-sm border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-800">
            {interestedCourses.length} / 5 selected
          </span>
        </div>

        {interestedCourses.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {interestedCourses.map((c) => (
              <span
                key={`sel-${c.masterCourseId}`}
                className="inline-flex items-center gap-1.5 rounded-sm bg-brand px-3 py-1 text-xs font-semibold text-white"
              >
                {c.title}
                <button
                  aria-label="Remove course of interest"
                  type="button"
                  onClick={() => {
                    setInterestedCourses((prev) =>
                      prev.filter((item) => item.masterCourseId !== c.masterCourseId),
                    );
                    if (error) setError(null);
                    scheduleValidation("interestedCourses");
                  }}
                  className="rounded-full text-amber-300 hover:text-white"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <input aria-label="Search courses"
          type="search"
          value={courseInterestQuery}
          onChange={(e) => setCourseInterestQuery(e.target.value)}
          placeholder="Search courses (e.g. Computer Science, Business, Chemistry)..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
        />

        <div
          className={`grid max-h-48 gap-2 overflow-y-auto rounded-xl border bg-slate-50/70 p-3 sm:grid-cols-2 ${
            fieldErrors.interestedCourses
              ? "border-red-500 ring-1 ring-red-500/30"
              : "border-slate-200"
          }`}
        >
          {masterCourseOptions
            .filter((mc) => {
              const q = courseInterestQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                mc.name.toLowerCase().includes(q) ||
                mc.code.toLowerCase().includes(q) ||
                mc.level.toLowerCase().includes(q)
              );
            })
            .map((mc) => {
              const selected = interestedCourses.some(
                (i) => i.masterCourseId === mc.id,
              );
              const disabled = !selected && interestedCourses.length >= 5;
              return (
                <label
                  key={mc.id}
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                    selected
                      ? "border-brand bg-blue-50/80 text-brand"
                      : disabled
                        ? "cursor-not-allowed border-slate-200 bg-slate-100/70 text-slate-400"
                        : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={disabled}
                    onChange={() => {
                      setInterestedCourses((prev) => {
                        if (selected) {
                          return prev.filter((i) => i.masterCourseId !== mc.id);
                        }
                        if (prev.length >= 5) return prev;
                        return [
                          ...prev,
                          {
                            masterCourseId: mc.id,
                            code: mc.code,
                            title: mc.name,
                          },
                        ];
                      });
                      if (error) setError(null);
                      scheduleValidation("interestedCourses");
                    }}
                    className="mt-0.5 accent-brand"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug">
                      {mc.name}
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      {mc.code} · {mc.level}
                    </span>
                  </span>
                </label>
              );
            })}
        </div>
        {fieldErrors.interestedCourses && (
          <p role="alert" className="mt-1 text-xs font-medium text-red-600">
            {fieldErrors.interestedCourses}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting || uploadingSec || uploadingGrad}
        className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
      >
        {submitting
          ? profile?.reviewRequired
            ? "Re-Submitting Application..."
            : "Submitting Profile..."
          : profile?.reviewRequired
            ? "Re-Submit Application"
            : "Submit Registration Form"}
      </button>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}
      </form>

      <ImageEditorModal
        file={pendingPhotoFile}
        preset="AVATAR_1_1"
        title="Adjust Student Profile Photo"
        uploading={uploadingPhoto}
        onCancel={() => setPendingPhotoFile(null)}
        onConfirm={handleConfirmStudentPhotoEdit}
      />

      <ConfirmDeleteModal
        open={pendingConfirm !== null}
        title={pendingConfirm?.title || "Confirm Removal"}
        itemName={pendingConfirm?.itemName || ""}
        confirmLabel={pendingConfirm?.confirmLabel || "Remove"}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          pendingConfirm?.onConfirm();
          setPendingConfirm(null);
        }}
      />
    </div>
  );
}
