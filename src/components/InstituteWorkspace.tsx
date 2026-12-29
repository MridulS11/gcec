"use client";

import { PublishProfileDetails } from "./PortalProfileInfo";
import { useCallback, useEffect, useRef, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";
import {
  formatPhoneDigitsForCountry,
  getPhoneRuleForCountry,
  validatePhoneForCountry,
} from "@/lib/locations";
import { ActionModal, ConfirmDeleteModal } from "./ActionModal";
import {
  deleteUploadedImages,
  ImageEditorModal,
  uploadEditedImage,
  type EditedImagePayload,
} from "./ImageEditorModal";
import { LocationHierarchyPicker } from "./LocationHierarchyPicker";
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
} from "./DataList";
import { type PermissionsMatrixState } from "./PermissionMatrixEditor";
import {
  InstituteActivitySection,
  type ActivityRecord,
} from "./InstituteActivitySection";
import { PortalSessionsSection } from "./PortalSessionsSection";
import {
  InstituteCoursesSection,
  type CourseRecord,
  type CourseSubjectRecord,
  type MasterCourseItem,
} from "./InstituteCoursesSection";
import {
  InstituteMembersSection,
  type JoinRequestRecord,
} from "./InstituteMembersSection";
import {
  InstituteProfileSection,
  type InstituteCustomSection,
} from "./InstituteProfileSection";
import {
  FULL_PERMS_MATRIX,
  InstituteRolesSection,
  type InvitationRecord,
  type MemberRecord,
  type RoleRecord,
} from "./InstituteRolesSection";
import {
  InstituteReferredStudentsSection,
  type ReferredStudentRecord,
} from "./InstituteReferredStudentsSection";
import { SidebarToggle } from "./SidebarToggle";

interface ValidatedInstituteOption {
  id: number;
  instituteCode: string;
  name: string;
}

interface MyJoinRequestRecord {
  id: number;
  instituteId: number;
  instituteName: string;
  instituteCode: string;
  applicantEmail: string;
  applicantName: string;
  status: string;
  assignedDepartmentName?: string | null;
  assignedRoleName?: string | null;
  createdAt: string;
}

interface DocItem {
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
}

interface InstituteRecord {
  id: number;
  instituteCode: string;
  shortTag: string;
  name: string;
  website: string | null;
  registrarPhone?: string | null;
  address: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pincode?: string | null;
  countryCode: string;
  stateCode: string;
  cityCode: string;
  validationStatus: string;
  reviewRequired?: boolean;
  reviewComment?: string | null;
  photoUrl?: string | null;
  description?: string | null;
  customSections?: InstituteCustomSection[];
  documents: DocItem[];
}

interface DepartmentRecord {
  id: number;
  parentDepartmentId: number | null;
  code: string;
  name: string;
}

interface GroupedDepartmentRecord extends DepartmentRecord {
  subDepartments?: DepartmentRecord[];
}

interface RbacState {
  accessLevel: "SUPER_ADMIN" | "VC_REGISTRAR" | "CUSTOM";
  isSuperAdmin: boolean;
  permissions: PermissionsMatrixState;
  scopedDepartmentIds: number[];
}

type SidebarTab =
  | "DEPARTMENTS"
  | "COURSES"
  | "MEMBERS"
  | "REFERRED_STUDENTS"
  | "ROLES_ACCESS"
  | "INSTITUTE_PROFILE"
  | "ACTIVITY"
  | "SESSIONS";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function InstituteWorkspace() {
  const [loading, setLoading] = useState(true);
  const [institute, setInstitute] = useState<InstituteRecord | null>(null);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [allDepartments, setAllDepartments] = useState<DepartmentRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [courseSubjects, setCourseSubjects] = useState<CourseSubjectRecord[]>(
    [],
  );
  const [masterCourses, setMasterCourses] = useState<MasterCourseItem[]>([]);
  const [scholarships, setScholarships] = useState<
    {
      id: number;
      title: string;
      description?: string | null;
      sponsor?: string | null;
      amountType?: string | null;
      percentage?: number | null;
      flatAmount?: number | null;
      flatCurrency?: string | null;
      eligibleMasterCourseIds?: number[];
    }[]
  >([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequestRecord[]>([]);
  const [myJoinRequests, setMyJoinRequests] = useState<MyJoinRequestRecord[]>(
    [],
  );
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [rbac, setRbac] = useState<RbacState>({
    accessLevel: "SUPER_ADMIN",
    isSuperAdmin: true,
    permissions: FULL_PERMS_MATRIX,
    scopedDepartmentIds: [],
  });
  const [referredStudents, setReferredStudents] = useState<
    ReferredStudentRecord[]
  >([]);
  const [activeTab, setActiveTab] = useState<SidebarTab>(() => {
    if (typeof window === "undefined") return "DEPARTMENTS";
    const t = new URLSearchParams(window.location.search).get("tab");
    if (
      t === "DEPARTMENTS" ||
      t === "COURSES" ||
      t === "MEMBERS" ||
      t === "REFERRED_STUDENTS" ||
      t === "ROLES_ACCESS" ||
      t === "INSTITUTE_PROFILE" ||
      t === "ACTIVITY" ||
      t === "SESSIONS"
    ) {
      return t;
    }
    try {
      const saved = JSON.parse(
        window.sessionStorage.getItem("gcec_portal_nav_v1:INSTITUTE") || "null",
      ) as { tab?: string } | null;
      if (
        saved?.tab === "DEPARTMENTS" ||
        saved?.tab === "COURSES" ||
        saved?.tab === "MEMBERS" ||
        saved?.tab === "REFERRED_STUDENTS" ||
        saved?.tab === "ROLES_ACCESS" ||
        saved?.tab === "INSTITUTE_PROFILE" ||
        saved?.tab === "ACTIVITY" ||
        saved?.tab === "SESSIONS"
      ) {
        return saved.tab;
      }
    } catch {
      // ignore
    }
    return "DEPARTMENTS";
  });
  const [membersDivision, setMembersDivision] = useState<
    "VIEW_MEMBERS" | "SEND_INVITES" | "REQUESTS"
  >(() => {
    if (typeof window === "undefined") return "VIEW_MEMBERS";
    const sub = new URLSearchParams(window.location.search).get("sub");
    if (sub === "VIEW_MEMBERS" || sub === "SEND_INVITES" || sub === "REQUESTS") {
      return sub;
    }
    try {
      const saved = JSON.parse(
        window.sessionStorage.getItem("gcec_portal_nav_v1:INSTITUTE") || "null",
      ) as { membersSub?: string } | null;
      if (
        saved?.membersSub === "VIEW_MEMBERS" ||
        saved?.membersSub === "SEND_INVITES" ||
        saved?.membersSub === "REQUESTS"
      ) {
        return saved.membersSub;
      }
    } catch {
      // ignore
    }
    return "VIEW_MEMBERS";
  });
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(
    {},
  );

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        "gcec_portal_nav_v1:INSTITUTE",
        JSON.stringify({ tab: activeTab, membersSub: membersDivision }),
      );
      const url = new URL(window.location.href);
      url.searchParams.set("tab", activeTab);
      if (activeTab === "MEMBERS") {
        url.searchParams.set("sub", membersDivision);
      } else {
        url.searchParams.delete("sub");
      }
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    } catch {
      // ignore
    }
  }, [activeTab, membersDivision]);

  useEffect(() => {
    const onNavigateTab = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: string }>).detail?.tab;
      if (
        tab === "DEPARTMENTS" ||
        tab === "COURSES" ||
        tab === "MEMBERS" ||
        tab === "REFERRED_STUDENTS" ||
        tab === "ROLES_ACCESS" ||
        tab === "INSTITUTE_PROFILE" ||
        tab === "ACTIVITY" ||
        tab === "SESSIONS"
      ) {
        setActiveTab(tab);
      }
    };
    window.addEventListener("gcec:navigate-tab", onNavigateTab);
    return () => {
      window.removeEventListener("gcec:navigate-tab", onNavigateTab);
    };
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [entryChoice, setEntryChoice] = useState<
    "CHOOSE" | "ONBOARD_INSTITUTE" | "WORK_IN_INSTITUTE"
  >("CHOOSE");
  const [availableInstituteCodes, setAvailableInstituteCodes] = useState<
    ValidatedInstituteOption[]
  >([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [submittingJoinRequest, setSubmittingJoinRequest] = useState(false);
  const [withdrawingRequestId, setWithdrawingRequestId] = useState<
    number | null
  >(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Onboarding Form State
  const hydratedReviewRef = useRef(false);
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const [stateName, setStateName] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [website, setWebsite] = useState("");
  const [registrarPhone, setRegistrarPhone] = useState("");
  const [address, setAddress] = useState("");
  const [institutePhotoUrl, setInstitutePhotoUrl] = useState("");
  const [uploadingInstPhoto, setUploadingInstPhoto] = useState(false);
  const [staffPhotoUrl, setStaffPhotoUrl] = useState("");
  const {
    fieldErrors: onboardingFieldErrors,
    scheduleValidation: scheduleOnboardingValidation,
    validateAll: validateOnboardingAll,
    setFieldError: setOnboardingFieldError,
  } = useDelayedFieldValidation<
    "name" | "pincode" | "country" | "state" | "city" | "registrarPhone" | "address"
  >({
    name: () =>
      name.trim().length < 2
        ? "Please enter the institute name (at least 2 characters)."
        : undefined,
    pincode: () =>
      !pincode.trim() ? "Please enter a pincode / postal code." : undefined,
    country: () => (!country.trim() ? "Please select a country." : undefined),
    state: () =>
      !stateName.trim() ? "Please select a state / province." : undefined,
    city: () => (!city.trim() ? "Please select a city." : undefined),
    registrarPhone: () => {
      if (!registrarPhone.trim()) {
        return "Please enter the registrar office contact number.";
      }
      if (country) {
        const check = validatePhoneForCountry(registrarPhone, country);
        if (!check.valid) return check.error || "Check the phone number and country code, then try again.";
      }
      return undefined;
    },
    address: () =>
      address.trim().length < 4
        ? "Please enter the campus address (at least 4 characters)."
        : undefined,
  });
  const [uploadingStaffPhoto, setUploadingStaffPhoto] = useState(false);
  const [pendingImageEdit, setPendingImageEdit] = useState<{
    file: File;
    target: "INSTITUTE" | "STAFF";
  } | null>(null);
  const [documents, setDocuments] = useState<DocItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [instPhotoError, setInstPhotoError] = useState<string | null>(null);
  const [staffPhotoError, setStaffPhotoError] = useState<string | null>(null);
  const [docUploadError, setDocUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Department Add, Configure, Delete & Sub-department states
  const [showAddDeptModal, setShowAddDeptModal] = useState(false);
  const [deptSearch, setDeptSearch] = useState("");
  const debouncedDeptSearch = useDebouncedValue(deptSearch, 250);
  const [deptPage, setDeptPage] = useState(1);
  const [deptPageSize, setDeptPageSize] = useState(10);
  const [pagedDepartments, setPagedDepartments] = useState<
    GroupedDepartmentRecord[]
  >([]);
  const [deptPagination, setDeptPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, 0),
  );
  const [deptFetching, setDeptFetching] = useState(false);
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [editingDeptModal, setEditingDeptModal] =
    useState<DepartmentRecord | null>(null);
  const [editDeptCode, setEditDeptCode] = useState("");
  const [editDeptName, setEditDeptName] = useState("");
  const [savingDeptModal, setSavingDeptModal] = useState(false);
  const [confirmDeleteDept, setConfirmDeleteDept] =
    useState<DepartmentRecord | null>(null);
  const [deletingDept, setDeletingDept] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    itemName: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  const [activeSubDeptParentId, setActiveSubDeptParentId] = useState<
    number | null
  >(null);
  const [subDeptRows, setSubDeptRows] = useState<
    { code: string; name: string }[]
  >([{ code: "", name: "" }]);
  const [savingSubDepts, setSavingSubDepts] = useState(false);
  const [extendingOfferId, setExtendingOfferId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/institute/onboarding", {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setInstitute(data.institute);
        if (data.institute?.reviewRequired && !hydratedReviewRef.current) {
          hydratedReviewRef.current = true;
          setName(data.institute.name || "");
          setCountry(data.institute.country || "");
          setStateName(data.institute.state || "");
          setCity(data.institute.city || "");
          setPincode(data.institute.pincode || "");
          setWebsite(data.institute.website || "");
          setRegistrarPhone(data.institute.registrarPhone || "");
          setAddress(data.institute.address || "");
          setInstitutePhotoUrl(data.institute.photoUrl || "");
          setStaffPhotoUrl(data.creatorPhotoUrl || "");
          setDocuments(
            Array.isArray(data.institute.documents)
              ? data.institute.documents
              : [],
          );
        }
        setDepartments(data.departments || []);
        setAllDepartments(data.allDepartments || data.departments || []);
        setCourses(data.courses || []);
        setCourseSubjects(data.courseSubjects || []);
        setMasterCourses(data.masterCourses || []);
        setScholarships(data.scholarships || []);
        setInvitations(data.invitations || []);
        setJoinRequests(data.joinRequests || []);
        setMyJoinRequests(data.myJoinRequests || []);
        setMembers(data.members || []);
        setRoles(data.roles || []);
        setActivities(data.activities || []);
        if (data.rbac) {
          setRbac(data.rbac);
        }
        if (
          data.institute?.validationStatus === "VALIDATED" &&
          (!data.rbac || data.rbac.permissions?.referredStudents?.view)
        ) {
          const refRes = await fetch("/api/institute/referred-students");
          const refData = await refRes.json().catch(() => ({}));
          if (refRes.ok && Array.isArray(refData.students)) {
            setReferredStudents(refData.students);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchDepartmentsPage = useCallback(async () => {
    setDeptFetching(true);
    try {
      const params = new URLSearchParams({
        page: String(deptPage),
        pageSize: String(deptPageSize),
      });
      if (debouncedDeptSearch.trim()) {
        params.set("q", debouncedDeptSearch.trim());
      }
      const res = await fetch(`/api/institute/departments?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedDepartments(data.departments || []);
        if (data.pagination) setDeptPagination(data.pagination);
      }
    } finally {
      setDeptFetching(false);
    }
  }, [deptPage, deptPageSize, debouncedDeptSearch]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (
      institute?.validationStatus === "VALIDATED" &&
      rbac.permissions.departments.view
    ) {
      const id = setTimeout(() => {
        void fetchDepartmentsPage();
      }, 0);
      return () => clearTimeout(id);
    }
  }, [
    institute?.validationStatus,
    rbac.permissions.departments.view,
    fetchDepartmentsPage,
  ]);

  useEffect(() => {
    if (entryChoice !== "WORK_IN_INSTITUTE") return;
    let active = true;
    const timer = setTimeout(() => {
      setLoadingCodes(true);
      fetch("/api/institutes/validated", { cache: "no-store" })
        .then((r) => r.json())
        .then((data) => {
          if (active && Array.isArray(data.institutes)) {
            setAvailableInstituteCodes(data.institutes);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingCodes(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [entryChoice]);

  async function handleSendJoinRequest(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = joinCodeInput.trim().toUpperCase();
    if (!trimmed) {
      setJoinError("Please enter an institute code.");
      return;
    }
    setJoinError(null);
    setSubmittingJoinRequest(true);
    try {
      const res = await fetch("/api/institute/join-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instituteCode: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to send joining request.";
        setJoinError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setJoinCodeInput("");
      showSnackbar(
        `Joining request sent to ${data.request?.instituteName || trimmed}.`,
      );
      await loadData();
    } finally {
      setSubmittingJoinRequest(false);
    }
  }

  async function handleWithdrawJoinRequest(requestId: number) {
    setJoinError(null);
    setWithdrawingRequestId(requestId);
    try {
      const res = await fetch("/api/institute/join-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, action: "WITHDRAW" }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to pull back joining request.";
        setJoinError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar("Joining request pulled back.", "info");
      await loadData();
    } finally {
      setWithdrawingRequestId(null);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setDocUploadError(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > MAX_FILE_BYTES) {
          setDocUploadError(`"${file.name}" exceeds the 5 MB per-document limit.`);
          continue;
        }
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/institute/upload", {
          method: "POST",
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) {
          const msg = data.error || "Document upload failed.";
          setDocUploadError(msg);
          showSnackbar(msg, "error");
          continue;
        }
        setDocuments((prev) => [...prev, data.document]);
        setDocUploadError(null);
        showSnackbar(`Uploaded "${file.name}".`);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error while uploading document.";
      setDocUploadError(msg);
      showSnackbar(msg, "error");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function handlePhotoUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    target: "INSTITUTE" | "STAFF",
  ) {
    const setPhotoErr =
      target === "INSTITUTE" ? setInstPhotoError : setStaffPhotoError;
    setPhotoErr(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoErr("Only JPG, PNG, or WEBP images are allowed for photos.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setPhotoErr(`Photo "${file.name}" exceeds the 5 MB limit.`);
      return;
    }

    setPendingImageEdit({ file, target });
  }

  async function handleConfirmImageEdit(payload: EditedImagePayload) {
    if (!pendingImageEdit) return;
    const { target } = pendingImageEdit;
    const setBusy =
      target === "INSTITUTE" ? setUploadingInstPhoto : setUploadingStaffPhoto;
    const setUrl =
      target === "INSTITUTE" ? setInstitutePhotoUrl : setStaffPhotoUrl;
    const setPhotoErr =
      target === "INSTITUTE" ? setInstPhotoError : setStaffPhotoError;

    setBusy(true);
    setPhotoErr(null);
    try {
      const result = await uploadEditedImage({
        originalFile: payload.originalFile,
        processedBlob: payload.processedBlob,
        slot: target === "INSTITUTE" ? "institute_banner" : "staff_photo",
      });
      setUrl(result.url);
      setPhotoErr(null);
      setPendingImageEdit(null);
      showSnackbar(
        target === "INSTITUTE"
          ? "Institute photo processed & saved in WebP."
          : "Onboarding staff photo processed & saved in WebP.",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Photo upload failed.";
      setPhotoErr(msg);
      setPendingImageEdit(null);
      showSnackbar(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleOnboardingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const validation = validateOnboardingAll([
      "name",
      "pincode",
      "country",
      "state",
      "city",
      "registrarPhone",
      "address",
    ]);
    if (!validation.valid) {
      setError(
        validation.firstError || "Please fix the highlighted fields before submitting.",
      );
      return;
    }
    if (!institutePhotoUrl) {
      const msg = "Please upload the institute photo / logo (max 5 MB).";
      setInstPhotoError(msg);
      setError(msg);
      return;
    }
    if (!staffPhotoUrl) {
      const msg =
        "Please upload the photo of the staff member onboarding the institute (max 5 MB).";
      setStaffPhotoError(msg);
      setError(msg);
      return;
    }
    if (documents.length === 0) {
      const msg =
        "Please upload at least one valid document (up to 5 MB each).";
      setDocUploadError(msg);
      setError(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/institute/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          country,
          state: stateName,
          city,
          pincode,
          website,
          registrarPhone,
          address,
          institutePhotoUrl,
          staffPhotoUrl,
          documents,
        }),
      });
      const raw = await res.text();
      let data: { error?: string; institute?: InstituteRecord } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        setError(`Server returned ${res.status} (non-JSON response).`);
        return;
      }
      if (!res.ok) {
        const msg = data.error || `Submission failed (${res.status}).`;
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      if (data.institute) {
        setInstitute(data.institute);
      }
      const wasReview = Boolean(institute?.reviewRequired);
      hydratedReviewRef.current = false;
      showSnackbar(
        wasReview
          ? "Institute application re-submitted for A2A validation."
          : "Institute submitted for A2A validation.",
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Submission error: ${err.message}`
          : "Network error while submitting. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddDepartment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/institute/departments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: deptCode,
        name: deptName,
        parentDepartmentId: null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = data.error || "Failed to add department.";
      setError(msg);
      showSnackbar(msg, "error");
      return;
    }
    const addedDeptName = data.department?.name || deptName;
    setDeptCode("");
    setDeptName("");
    setShowAddDeptModal(false);
    showSnackbar(`Department "${addedDeptName}" added.`);
    await Promise.all([loadData(), fetchDepartmentsPage()]);
  }

  function startEditDept(d: DepartmentRecord) {
    setError(null);
    setEditingDeptModal(d);
    setEditDeptCode(d.code);
    setEditDeptName(d.name);
  }

  async function handleSaveDeptModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDeptModal) return;
    setError(null);
    setSavingDeptModal(true);
    try {
      const res = await fetch("/api/institute/departments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId: editingDeptModal.id,
          code: editDeptCode,
          name: editDeptName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update department.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setEditingDeptModal(null);
      showSnackbar(`Updated department "${data.department?.name || editDeptName}".`);
      await Promise.all([loadData(), fetchDepartmentsPage()]);
    } finally {
      setSavingDeptModal(false);
    }
  }

  async function handleConfirmDeleteDept() {
    if (!confirmDeleteDept) return;
    setError(null);
    setDeletingDept(true);
    try {
      const res = await fetch(
        `/api/institute/departments?departmentId=${confirmDeleteDept.id}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete department.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const deletedName = confirmDeleteDept.name;
      setConfirmDeleteDept(null);
      showSnackbar(`Deleted department "${deletedName}".`);
      await Promise.all([loadData(), fetchDepartmentsPage()]);
    } finally {
      setDeletingDept(false);
    }
  }

  function openSubDeptEditor(parentId: number) {
    setError(null);
    if (activeSubDeptParentId === parentId) {
      setActiveSubDeptParentId(null);
      return;
    }
    setActiveSubDeptParentId(parentId);
    setSubDeptRows([{ code: "", name: "" }]);
  }

  function updateSubDeptRow(
    idx: number,
    field: "code" | "name",
    value: string,
  ) {
    setSubDeptRows((prev) =>
      prev.map((row, i) =>
        i === idx
          ? { ...row, [field]: field === "code" ? value.toUpperCase() : value }
          : row,
      ),
    );
  }

  async function handleSaveSubDepartments(
    e: React.FormEvent,
    parentDepartmentId: number,
  ) {
    e.preventDefault();
    setError(null);
    const valid = subDeptRows.filter((r) => r.code.trim() && r.name.trim());
    if (valid.length === 0) {
      setError("Please fill in at least one sub-department code and name.");
      return;
    }
    setSavingSubDepts(true);
    try {
      const res = await fetch("/api/institute/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentDepartmentId,
          subDepartments: valid,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to add sub-departments.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setActiveSubDeptParentId(null);
      setSubDeptRows([{ code: "", name: "" }]);
      showSnackbar(
        `Added ${valid.length} sub-department${valid.length > 1 ? "s" : ""}.`,
      );
      await Promise.all([loadData(), fetchDepartmentsPage()]);
    } finally {
      setSavingSubDepts(false);
    }
  }

  async function handleExtendOffer(referralId: number) {
    setError(null);
    setExtendingOfferId(referralId);
    try {
      const res = await fetch("/api/institute/referred-students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referralId, action: "EXTEND_OFFER" }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to extend admission offer.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar("Admission offer extended to student.");
      await loadData();
    } finally {
      setExtendingOfferId(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-6 py-10">
        <div className="ui-section p-8 text-sm text-slate-500">
          Loading institute status...
        </div>
      </div>
    );
  }

  // 1. Entry Choice / Onboarding / Joining Request (or Re-Application when Marked for Review)
  if (!institute || institute.reviewRequired) {
    const isReapplication = Boolean(institute?.reviewRequired);
    const myPendingRequests = myJoinRequests.filter(
      (req) => req.status === "PENDING",
    );

    if (!isReapplication && entryChoice === "CHOOSE") {
      return (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-10">
          <div className="ui-section p-6">
            <h2 className="font-display text-2xl font-semibold text-brand">
              Welcome to the Institute Portal
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose how you would like to proceed with your institute account.
            </p>
          </div>

          {myPendingRequests.length > 0 && (
            <div className="ui-section ui-section-warn p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="rounded-md bg-amber-200/80 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                    Pending Joining Request
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-brand">
                    Waiting for {myPendingRequests[0].instituteName} (
                    <span className="font-mono">
                      {myPendingRequests[0].instituteCode}
                    </span>
                    ) to assign a department &amp; role.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={withdrawingRequestId === myPendingRequests[0].id}
                    onClick={() =>
                      setPendingConfirm({
                        title: "Pull Back Joining Request",
                        itemName: `your joining request to ${myPendingRequests[0].instituteName} (${myPendingRequests[0].instituteCode})`,
                        confirmLabel: "Pull Back Request",
                        onConfirm: () =>
                          void handleWithdrawJoinRequest(
                            myPendingRequests[0].id,
                          ),
                      })
                    }
                    className="rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    {withdrawingRequestId === myPendingRequests[0].id
                      ? "Pulling back..."
                      : "Pull Back Request"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setJoinError(null);
                      setEntryChoice("WORK_IN_INSTITUTE");
                    }}
                    className="rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                  >
                    Manage Requests →
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            <button
              type="button"
              onClick={() => setEntryChoice("ONBOARD_INSTITUTE")}
              className="flex flex-col justify-between ui-section p-6 text-left transition-all"
            >
              <div>
                <span className="rounded-md bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                  New Institution
                </span>
                <h3 className="font-display mt-3 text-xl font-semibold text-brand">
                  Onboard your institute
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Register your university or college, submit registrar details,
                  and upload verification documents for A2A Admin approval.
                </p>
              </div>
              <span className="mt-6 text-xs font-bold text-blue-700">
                Start Onboarding →
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setJoinError(null);
                setEntryChoice("WORK_IN_INSTITUTE");
              }}
              className="flex flex-col justify-between ui-section p-6 text-left transition-all"
            >
              <div>
                <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800">
                  Existing Member
                </span>
                <h3 className="font-display mt-3 text-xl font-semibold text-brand">
                  I work in an institute
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Enter your institution&apos;s official institute code to send
                  a joining request for department and role assignment.
                </p>
              </div>
              <span className="mt-6 text-xs font-bold text-blue-700">
                Join by Institute Code →
              </span>
            </button>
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

    if (!isReapplication && entryChoice === "WORK_IN_INSTITUTE") {
      const activePendingRequest = myPendingRequests[0] ?? null;

      return (
        <div className="mx-auto w-full max-w-3xl px-6 py-10">
          <div className="ui-section p-6 sm:p-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-brand">
                  Join an Institute by Code
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Enter the exact institute code provided by your institution to
                  send a joining request.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEntryChoice("CHOOSE")}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                ← Back to options
              </button>
            </div>

            {activePendingRequest && (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <p className="font-bold">Active Joining Request Pending</p>
                <p className="mt-0.5 text-amber-900">
                  You already have an active joining request for{" "}
                  <strong>
                    {activePendingRequest.instituteName} (
                    {activePendingRequest.instituteCode})
                  </strong>
                  . You can only have one active joining request at a time—pull
                  it back below if you wish to apply to another institute.
                </p>
              </div>
            )}

            <form onSubmit={handleSendJoinRequest} className="mt-5 space-y-4">
              {joinError && (
                <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {joinError}
                </p>
              )}

              <div>
                <label htmlFor="field-instituteworkspace-1138" className="mb-1.5 block text-xs font-bold text-slate-600">
                  Institute Code
                </label>
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input id="field-instituteworkspace-1138"
                    type="text"
                    required
                    disabled={activePendingRequest !== null}
                    value={joinCodeInput}
                    onChange={(e) => {
                      setJoinCodeInput(e.target.value.toUpperCase());
                      if (joinError) setJoinError(null);
                    }}
                    placeholder="Enter Institute Code (e.g. PC-USCASA-26)"
                    className="flex-1 rounded-lg border border-blue-300/90 bg-blue-50/40 px-3.5 py-2.5 font-mono text-sm font-semibold uppercase tracking-wide text-slate-900 shadow-2xs transition-colors placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-500 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={
                      activePendingRequest !== null ||
                      submittingJoinRequest ||
                      !joinCodeInput.trim()
                    }
                    className="shrink-0 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                  >
                    {submittingJoinRequest
                      ? "Sending Request..."
                      : "Send Joining Request"}
                  </button>
                </div>

                {/* Temporary subtext showing valid institute codes */}
                <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">
                    Available institute codes:{" "}
                  </span>
                  {loadingCodes ? (
                    <span className="text-slate-400">Loading codes...</span>
                  ) : availableInstituteCodes.length === 0 ? (
                    <span className="text-slate-400">
                      No validated active institutes available right now.
                    </span>
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
                      {availableInstituteCodes.map((inst) => (
                        <button
                          key={inst.id}
                          type="button"
                          disabled={activePendingRequest !== null}
                          onClick={() => {
                            setJoinCodeInput(inst.instituteCode);
                            if (joinError) setJoinError(null);
                          }}
                          title={inst.name}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-brand transition-colors hover:border-blue-400 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {inst.instituteCode}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              </div>
            </form>

            {myJoinRequests.length > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="text-xs font-bold text-slate-500">
                  Your Joining Requests ({myJoinRequests.length})
                </h3>
                <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {myJoinRequests.map((reqRow) => (
                    <div
                      key={reqRow.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-brand">
                          {reqRow.instituteName}{" "}
                          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                            {reqRow.instituteCode}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Submitted{" "}
                          {new Date(reqRow.createdAt).toLocaleDateString()}
                          {reqRow.assignedDepartmentName && reqRow.assignedRoleName
                            ? ` · Assigned: ${reqRow.assignedDepartmentName} (${reqRow.assignedRoleName})`
                            : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <DataListStatusBadge
                          tone={
                            reqRow.status === "ACCEPTED"
                              ? "success"
                              : reqRow.status === "REJECTED" ||
                                  reqRow.status === "WITHDRAWN"
                                ? "danger"
                                : "warning"
                          }
                          label={reqRow.status}
                        />
                        {reqRow.status === "PENDING" && (
                          <button
                            type="button"
                            disabled={withdrawingRequestId === reqRow.id}
                            onClick={() =>
                              setPendingConfirm({
                                title: "Pull Back Joining Request",
                                itemName: `your joining request to ${reqRow.instituteName} (${reqRow.instituteCode})`,
                                confirmLabel: "Pull Back Request",
                                onConfirm: () =>
                                  void handleWithdrawJoinRequest(reqRow.id),
                              })
                            }
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            {withdrawingRequestId === reqRow.id
                              ? "Pulling back..."
                              : "Pull Back Request"}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
      <div className="mx-auto w-full max-w-4xl px-6 py-10">
        <div className="ui-section p-6 sm:p-8">
        <div className="flex items-start justify-between border-b border-slate-100 pb-4">
          <div>
            <span className="rounded-md bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
              {isReapplication
                ? "Re-Application Required"
                : "Step 1 · Verification Required"}
            </span>
            <h2 className="font-display mt-2 text-xl font-semibold text-brand">
              {isReapplication
                ? "Re-Submit Institute Onboarding Details"
                : "Institute Onboarding & Document Submission"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isReapplication
                ? "Your previous submission was marked for review. Please address the reviewer comment below and re-submit your form."
                : "Complete this form and upload supporting accreditation documents (up to 5 MB each). Operations remain locked until A2A Admin approves your institute."}
            </p>
          </div>
          {!isReapplication && (
            <button
              type="button"
              onClick={() => setEntryChoice("CHOOSE")}
              className="shrink-0 text-xs font-semibold text-blue-700 hover:underline"
            >
              ← Back to options
            </button>
          )}
        </div>

        {isReapplication && institute?.reviewComment && (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs text-amber-950">
            <p className="font-bold text-amber-800">
              Reviewer Comment for Re-Application
            </p>
            <p className="mt-1.5 whitespace-pre-line leading-relaxed">
              {institute.reviewComment}
            </p>
          </div>
        )}

        <form onSubmit={handleOnboardingSubmit} noValidate className="mt-6 space-y-5">
          <div>
            <label htmlFor="field-instituteworkspace-1329" className="block text-xs font-bold text-slate-600">
              Institute Name
            </label>
            <input id="field-instituteworkspace-1329"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
                scheduleOnboardingValidation("name");
              }}
              placeholder="e.g. Princeton College"
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                onboardingFieldErrors.name
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600"
              }`}
            />
            {onboardingFieldErrors.name ? (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {onboardingFieldErrors.name}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                System automatically generates a unique short tag (max 4 letters)
                and canonical Institute ID.
              </p>
            )}
          </div>

          <LocationHierarchyPicker
            country={country}
            state={stateName}
            city={city}
            pincode={pincode}
            onCountryChange={(val) => {
              setCountry(val);
              if (error) setError(null);
              scheduleOnboardingValidation("country");
            }}
            onStateChange={(val) => {
              setStateName(val);
              if (error) setError(null);
              scheduleOnboardingValidation("state");
            }}
            onCityChange={(val) => {
              setCity(val);
              if (error) setError(null);
              scheduleOnboardingValidation("city");
            }}
            onPincodeChange={(val) => {
              setPincode(val);
              if (error) setError(null);
              scheduleOnboardingValidation("pincode");
            }}
            errors={{
              pincode: onboardingFieldErrors.pincode,
              country: onboardingFieldErrors.country,
              state: onboardingFieldErrors.state,
              city: onboardingFieldErrors.city,
            }}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="field-instituteworkspace-1396" className="block text-xs font-bold text-slate-600">
                Registrar Office Contact Number
              </label>
              <div
                className={`mt-1 flex overflow-hidden rounded-lg border focus-within:border-blue-600 ${
                  onboardingFieldErrors.registrarPhone
                    ? "border-red-500 ring-1 ring-red-500/30"
                    : "border-slate-300"
                }`}
              >
                <span className="flex min-w-[60px] shrink-0 items-center justify-center border-r border-slate-200 bg-slate-100 px-2.5 text-xs font-semibold text-slate-700">
                  {country ? getPhoneRuleForCountry(country).dialCode : "Code"}
                </span>
                <input id="field-instituteworkspace-1396"
                  type="tel"
                  required
                  value={registrarPhone}
                  onChange={(e) => {
                    setRegistrarPhone(
                      country
                        ? formatPhoneDigitsForCountry(e.target.value, country)
                        : e.target.value,
                    );
                    if (error) setError(null);
                    scheduleOnboardingValidation("registrarPhone");
                  }}
                  onBlur={() => {
                    if (country && registrarPhone.trim()) {
                      const check = validatePhoneForCountry(
                        registrarPhone,
                        country,
                      );
                      setOnboardingFieldError(
                        "registrarPhone",
                        check.valid ? undefined : check.error,
                      );
                    }
                  }}
                  placeholder={
                    country
                      ? getPhoneRuleForCountry(country).placeholder
                      : "Select country first"
                  }
                  className="w-full px-3 py-2 text-sm focus:outline-none"
                />
              </div>
              {onboardingFieldErrors.registrarPhone ? (
                <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                  {onboardingFieldErrors.registrarPhone}
                </p>
              ) : (
                country && (() => {
                  const rule = getPhoneRuleForCountry(country);
                  const digitLabel =
                    rule.minDigits === rule.maxDigits
                      ? `${rule.minDigits} digits`
                      : `${rule.minDigits}–${rule.maxDigits} digits`;
                  return (
                    <p className="mt-1 text-xs text-slate-500">
                      Auto-formatted for {country} ({rule.dialCode}, {digitLabel}).
                    </p>
                  );
                })()
              )}
            </div>
            <div>
              <label htmlFor="field-instituteworkspace-1462" className="block text-xs font-bold text-slate-600">
                Official Website (Optional)
              </label>
              <input id="field-instituteworkspace-1462"
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://institute.edu"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-600">Start with https://</p>
            </div>
          </div>

          <div>
            <label htmlFor="field-instituteworkspace-1476" className="block text-xs font-bold text-slate-600">
              Campus Address
            </label>
            <input id="field-instituteworkspace-1476"
              type="text"
              required
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                if (error) setError(null);
                scheduleOnboardingValidation("address");
              }}
              placeholder="City, State, Country"
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                onboardingFieldErrors.address
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-300 focus:border-blue-600"
              }`}
            />
            {onboardingFieldErrors.address && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {onboardingFieldErrors.address}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div
              className={`rounded-xl border bg-slate-50/70 p-3.5 ${
                instPhotoError
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-200"
              }`}
            >
              <label htmlFor="field-instituteworkspace-1510" className="block text-xs font-bold text-slate-600">
                Institute Photo / Logo (Required)
              </label>
              <div className="mt-2 flex items-center gap-3">
                {institutePhotoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={institutePhotoUrl}
                    alt="Institute preview"
                    className="h-14 w-14 shrink-0 rounded-xl border border-slate-300 object-cover bg-white"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-400">
                    Institute
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <input id="field-instituteworkspace-1510"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handlePhotoUpload(e, "INSTITUTE")}
                    disabled={uploadingInstPhoto}
                    className="block w-full text-xs text-slate-600 file:mr-2.5 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                  />
                  {uploadingInstPhoto && (
                    <p className="text-xs text-blue-700">Uploading...</p>
                  )}
                  {instPhotoError && (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {instPhotoError}
                    </p>
                  )}
                  {institutePhotoUrl && !uploadingInstPhoto && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-emerald-700">
                        Uploaded
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            title: "Remove Institute Photo",
                            itemName: "the uploaded institute photo / logo",
                            confirmLabel: "Remove Photo",
                            onConfirm: () => {
                              const urlToDelete = institutePhotoUrl;
                              setInstitutePhotoUrl("");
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
            </div>

            <div
              className={`rounded-xl border bg-slate-50/70 p-3.5 ${
                staffPhotoError
                  ? "border-red-500 ring-1 ring-red-500/30"
                  : "border-slate-200"
              }`}
            >
              <label htmlFor="field-instituteworkspace-1578" className="block text-xs font-bold text-slate-600">
                Onboarding Staff Photo (Required)
              </label>
              <div className="mt-2 flex items-center gap-3">
                {staffPhotoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={staffPhotoUrl}
                    alt="Staff preview"
                    className="h-14 w-14 shrink-0 rounded-full border border-slate-300 object-cover bg-white"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-400">
                    Staff
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <input id="field-instituteworkspace-1578"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handlePhotoUpload(e, "STAFF")}
                    disabled={uploadingStaffPhoto}
                    className="block w-full text-xs text-slate-600 file:mr-2.5 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                  />
                  {uploadingStaffPhoto && (
                    <p className="text-xs text-blue-700">Uploading...</p>
                  )}
                  {staffPhotoError && (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {staffPhotoError}
                    </p>
                  )}
                  {staffPhotoUrl && !uploadingStaffPhoto && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-emerald-700">
                        Uploaded
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            title: "Remove Staff Photo",
                            itemName: "the uploaded onboarding staff photo",
                            confirmLabel: "Remove Photo",
                            onConfirm: () => {
                              const urlToDelete = staffPhotoUrl;
                              setStaffPhotoUrl("");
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
            </div>
          </div>

          <div>
            <label htmlFor="field-instituteworkspace-1641" className="block text-xs font-bold text-slate-600">
              Verification Documents (PDF / JPG / PNG, max 5 MB each)
            </label>
            <input id="field-instituteworkspace-1641"
              type="file"
              multiple
              accept=".pdf,image/jpeg,image/png,image/webp"
              onChange={handleFileSelect}
              disabled={uploading}
              className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
            />
            {uploading && (
              <p className="mt-1.5 text-xs text-blue-700">Uploading document...</p>
            )}
            {docUploadError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
                {docUploadError}
              </p>
            )}
            {documents.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {documents.map((doc, idx) => (
                  <li
                    key={`${doc.name}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-800">
                      {documents.length === 1
                        ? "Uploaded Document"
                        : `Document ${idx + 1}`}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-500">
                        {(doc.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            title: "Remove Document",
                            itemName:
                              documents.length === 1
                                ? "this uploaded document"
                                : `Document ${idx + 1}`,
                            confirmLabel: "Remove Document",
                            onConfirm: () => {
                              setDocuments((prev) =>
                                prev.filter((_, i) => i !== idx),
                              );
                            },
                          })
                        }
                        className="font-semibold text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || uploading}
            className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {submitting
              ? isReapplication
                ? "Re-Submitting Application..."
                : "Submitting for Validation..."
              : isReapplication
                ? "Re-Submit Institute Application"
                : "Submit Institute for Admin Validation"}
          </button>

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}
        </form>
        </div>

        <ImageEditorModal
          file={pendingImageEdit?.file ?? null}
          preset={
            pendingImageEdit?.target === "INSTITUTE"
              ? "BANNER_16_10"
              : "AVATAR_1_1"
          }
          title={
            pendingImageEdit?.target === "INSTITUTE"
              ? "Adjust Institute Photo / Banner"
              : "Adjust Onboarding Staff Photo"
          }
          uploading={uploadingInstPhoto || uploadingStaffPhoto}
          onCancel={() => setPendingImageEdit(null)}
          onConfirm={handleConfirmImageEdit}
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

  // 2. Locked State (Approval Awaited)
  if (institute.validationStatus !== "VALIDATED") {
    return (
      <div className="mx-auto w-full max-w-4xl px-6 py-10">
        <div className="ui-section ui-section-warn p-6 sm:p-8">
        <span className="rounded-md bg-amber-200/80 px-2.5 py-1 text-xs font-bold text-amber-950">
          Approval Awaited · Operations Locked
        </span>
        <h2 className="font-display mt-3 text-xl font-semibold text-brand">
          {institute.name} ({institute.instituteCode})
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">
          Your institute has been submitted for A2A Admin validation. Approval is
          awaited—sidebar options to add courses, invite members, and view
          referred students will unlock automatically once approved.
        </p>

        <div className="mt-5 rounded-xl border border-amber-200 bg-white p-4">
          <p className="text-xs font-bold text-slate-500">
            Submitted Documents
          </p>
          <ul className="mt-2 space-y-1 text-xs text-slate-700">
            {institute.documents.map((doc, idx) => (
              <li key={`${doc.name}-${idx}`}>
                •{" "}
                {institute.documents.length === 1
                  ? "Uploaded Document"
                  : `Document ${idx + 1}`}{" "}
                ({(doc.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
              </li>
            ))}
          </ul>
        </div>
        </div>
      </div>
    );
  }

  // 3. Validated Institute Workspace with Full-Height Left Sidebar
  const allSidebarItems: {
    id: SidebarTab;
    label: string;
    allowed: boolean;
    badge?: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: "DEPARTMENTS",
      label: "Departments",
      allowed: rbac.permissions.departments.view,
      badge: departments.length,
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
        </svg>
      ),
    },
    {
      id: "COURSES",
      label: "Add Courses",
      allowed: rbac.permissions.courses.view,
      badge: courses.length,
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      ),
    },
    {
      id: "MEMBERS",
      label: "Members & Invites",
      allowed: rbac.permissions.members.view,
      badge:
        members.length +
        joinRequests.filter((r) => r.status === "PENDING").length,
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      id: "REFERRED_STUDENTS",
      label: "Referred Students",
      allowed: rbac.permissions.referredStudents.view,
      badge: referredStudents.length,
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      ),
    },
    {
      id: "ROLES_ACCESS",
      label: "Roles & Access",
      allowed: rbac.permissions.rolesAccess.view,
      badge: roles.length,
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
    {
      id: "INSTITUTE_PROFILE",
      label: "Institute Page",
      allowed:
        rbac.isSuperAdmin ||
        rbac.accessLevel === "VC_REGISTRAR" ||
        (rbac.permissions.departments.view &&
          rbac.scopedDepartmentIds.length === 0),
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M4 20h16M5 20V6l7-3 7 3v14M9 11h6M9 15h4" />
        </svg>
      ),
    },
    {
      id: "ACTIVITY",
      label: "Activity Log",
      allowed: rbac.permissions.activity?.view ?? false,
      badge: activities.length,
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 15" />
        </svg>
      ),
    },
    {
      id: "SESSIONS",
      label: "Active Sessions",
      allowed:
        rbac.isSuperAdmin ||
        rbac.accessLevel === "VC_REGISTRAR" ||
        (rbac.permissions.sessions?.view ?? false),
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <rect x="2" y="4" width="20" height="14" rx="2" />
          <path d="M8 20h8M12 18v2" />
        </svg>
      ),
    },
  ];

  const sidebarItems = allSidebarItems.filter((item) => item.allowed);
  const currentTab: SidebarTab = sidebarItems.some((i) => i.id === activeTab)
    ? activeTab
    : sidebarItems[0]?.id ?? "DEPARTMENTS";

  const parentDepartments = departments.filter((d) => !d.parentDepartmentId);
  const subDeptsByParent = new Map<number, DepartmentRecord[]>();
  for (const d of departments) {
    if (d.parentDepartmentId) {
      const list = subDeptsByParent.get(d.parentDepartmentId) ?? [];
      list.push(d);
      subDeptsByParent.set(d.parentDepartmentId, list);
    }
  }

  const accessBadgeText =
    rbac.accessLevel === "SUPER_ADMIN"
      ? "Institute Super-Admin"
      : rbac.accessLevel === "VC_REGISTRAR"
        ? "VC / Registrar (Full Access)"
        : "Granular Member Access";

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row lg:overflow-hidden">
      {/* Full-Height Left Sidebar */}
      <h1 className="sr-only">Institute portal workspace</h1>
      <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:h-full lg:w-72 lg:border-b-0 lg:border-r ui-sidebar">
        <div className="flex items-center gap-3 border-b border-slate-100 p-5">
          <PublishProfileDetails
            heading="Institute information"
            name={institute.name}
            photoUrl={institute.photoUrl}
            status="Approved & Listed"
            rows={[
              ["Institute ID", institute.instituteCode],
              ["Short tag", institute.shortTag],
              [
                "Address",
                [
                  institute.address,
                  institute.city || institute.cityCode,
                  institute.state || institute.stateCode,
                  institute.country || institute.countryCode,
                  institute.pincode,
                ]
                  .filter(Boolean)
                  .join(", "),
              ],
              ...(institute.website
                ? [["Website", institute.website] as [string, string]]
                : []),
              ["Your access", accessBadgeText],
            ]}
          />
          {institute.photoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={institute.photoUrl}
              alt=""
              className="h-14 w-14 shrink-0 rounded-sm border border-slate-200 object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="font-display flex h-14 w-14 shrink-0 items-center justify-center rounded-sm bg-brand text-lg font-semibold text-white"
            >
              {institute.shortTag.slice(0, 3)}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold leading-snug text-slate-900">
              {institute.name}
            </h2>
            {institute.pincode && (
              <p className="mt-0.5 text-sm text-slate-500">
                Pincode {institute.pincode}
              </p>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <nav
            aria-label="Institute Workspace"
            className="flex gap-1.5 overflow-x-auto lg:flex-col lg:gap-0 lg:divide-y lg:divide-slate-200 dark:divide-white/10"
          >
            {sidebarItems.map((item) => {
              const subItems =
                item.id === "MEMBERS"
                  ? [
                      {
                        id: "VIEW_MEMBERS" as const,
                        label: "Members Directory",
                      },
                      {
                        id: "SEND_INVITES" as const,
                        label: "Send Invites",
                      },
                      {
                        id: "REQUESTS" as const,
                        label: "Join Requests",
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
                      currentTab === item.id
                        ? "bg-blue-50 text-blue-800"
                        : "text-slate-700 hover:bg-slate-50 hover:text-brand"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className={
                          currentTab === item.id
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
                            currentTab === item.id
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
                            currentTab === item.id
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
                          className={`ui-submenu ml-12 py-1.5 pr-3 transition-transform duration-300 ease-out dark:border-slate-700 ${
                            isExpanded ? "translate-y-0" : "-translate-y-1"
                          }`}
                        >
                          {subItems.map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              tabIndex={isExpanded ? 0 : -1}
                              onClick={() => {
                                setActiveTab("MEMBERS");
                                setMembersDivision(sub.id);
                              }}
                              className={`flex w-full items-center py-1.5 text-left text-sm underline-offset-4 transition-colors ${
                                currentTab === "MEMBERS" &&
                                membersDivision === sub.id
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
          <p className="text-xs text-slate-500">Institute ID</p>
          <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
            {institute.instituteCode}
          </p>
        </div>
      </aside>
      <SidebarToggle />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 bg-slate-50/70 p-4 lg:overflow-y-auto lg:p-6 dark:bg-canvas">
        <div className="w-full space-y-5">
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}
          {sidebarItems.length === 0 && (
            <div className="ui-section p-8 text-center text-sm text-slate-500">
              No sections have been assigned to your role yet. Contact your
              Vice-Chancellor / Registrar Office.
            </div>
          )}

          {currentTab === "DEPARTMENTS" && rbac.permissions.departments.view && (
            <DataListShell>
              <div className="ui-head mb-4 flex flex-wrap items-center gap-3">
                <div>
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    Departments &amp; Sub-Departments ({parentDepartments.length})
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Add a department first, then add one or multiple
                    sub-departments directly underneath it.
                  </p>
                </div>

                <div className="ui-actions">
                  <DataListSearchInput
                    value={deptSearch}
                    onChange={(next) => {
                      setDeptSearch(next);
                      setDeptPage(1);
                    }}
                    placeholder="Search departments & sub-depts..."
                  />
                  {rbac.permissions.departments.manage &&
                    (rbac.isSuperAdmin ||
                      rbac.accessLevel === "VC_REGISTRAR" ||
                      rbac.scopedDepartmentIds.length === 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setShowAddDeptModal(true);
                      }}
                      className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      + Add Department
                    </button>
                  )}
                </div>
              </div>

              <DataListContainer minWidthClass="min-w-[700px]">
                <DataListHeader columnsClass="grid-cols-[minmax(190px,1.8fr)_minmax(190px,1.8fr)_110px_270px]">
                  <DataListHeaderCell label="Department" sortable />
                  <DataListHeaderCell label="Sub-Departments" />
                  <DataListHeaderCell label="Status" sortable />
                  <DataListHeaderCell label="Actions" alignRight />
                </DataListHeader>

                {(() => {
                  if (pagedDepartments.length === 0) {
                    return (
                      <DataListEmpty
                        message={
                          !debouncedDeptSearch.trim()
                            ? "No departments added yet. Click '+ Add Department' to create one."
                            : "No departments match your search."
                        }
                      />
                    );
                  }

                  return (
                    <DataListBody>
                      {pagedDepartments.map((parent) => {
                        const children = parent.subDepartments ?? [];
                        const isAddingSub = activeSubDeptParentId === parent.id;
                        return (
                          <DataListRow
                            key={parent.id}
                            columnsClass="grid-cols-[minmax(190px,1.8fr)_minmax(190px,1.8fr)_110px_270px]"
                            expandedContent={
                              children.length > 0 || isAddingSub ? (
                                <div className="space-y-3">
                                  {children.length > 0 && (
                                    <div className="flex flex-wrap gap-2">
                                      {children.map((sub) => (
                                        <span
                                          key={sub.id}
                                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                        >
                                          <span className="font-semibold">
                                            {sub.name}
                                          </span>
                                          <span className="font-mono text-xs text-slate-400">
                                            ({sub.code})
                                          </span>
                                          {rbac.permissions.departments.manage && (
                                            <button
                                              type="button"
                                              onClick={() => startEditDept(sub)}
                                              className="ml-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300"
                                            >
                                              Configure
                                            </button>
                                          )}
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  {isAddingSub && (
                                    <form
                                      onSubmit={(e) =>
                                        handleSaveSubDepartments(e, parent.id)
                                      }
                                      className="space-y-2.5 rounded-xl border border-blue-200 bg-white p-3.5 dark:border-blue-800/60 dark:bg-slate-900"
                                    >
                                      <div className="flex items-center justify-between">
                                        <p className="text-xs font-bold text-blue-800 dark:text-blue-300">
                                          Add Sub-Departments under{" "}
                                          {parent.name}
                                        </p>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSubDeptRows((prev) => [
                                              ...prev,
                                              { code: "", name: "" },
                                            ])
                                          }
                                          className="text-xs font-bold text-blue-700 hover:underline dark:text-blue-400"
                                        >
                                          + Add another row
                                        </button>
                                      </div>

                                      <div className="space-y-2">
                                        {subDeptRows.map((row, idx) => (
                                          <div key={idx} className="flex gap-2">
                                            <input aria-label="Sub-department code"
                                              type="text"
                                              required
                                              value={row.code}
                                              onChange={(e) =>
                                                updateSubDeptRow(
                                                  idx,
                                                  "code",
                                                  e.target.value,
                                                )
                                              }
                                              placeholder="Code (e.g. AI_ML)"
                                              className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs uppercase dark:border-slate-700 dark:bg-slate-800"
                                            />
                                            <input aria-label="Sub-Department Name"
                                              type="text"
                                              required
                                              value={row.name}
                                              onChange={(e) =>
                                                updateSubDeptRow(
                                                  idx,
                                                  "name",
                                                  e.target.value,
                                                )
                                              }
                                              placeholder="Sub-Department Name"
                                              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                                            />
                                            {subDeptRows.length > 1 && (
                                              <button
                                                aria-label={`Remove sub-department ${idx + 1}`}
                                                type="button"
                                                onClick={() =>
                                                  setPendingConfirm({
                                                    title:
                                                      "Remove Sub-Department Row",
                                                    itemName:
                                                      subDeptRows[idx]?.name.trim() ||
                                                      `Sub-Department ${idx + 1}`,
                                                    confirmLabel: "Remove Row",
                                                    onConfirm: () =>
                                                      setSubDeptRows((prev) =>
                                                        prev.filter(
                                                          (_, i) => i !== idx,
                                                        ),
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

                                      <button
                                        type="submit"
                                        disabled={savingSubDepts}
                                        className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600"
                                      >
                                        {savingSubDepts
                                          ? "Saving..."
                                          : `Save ${subDeptRows.length} Sub-Department${subDeptRows.length > 1 ? "s" : ""}`}
                                      </button>
                                    </form>
                                  )}
                                </div>
                              ) : undefined
                            }
                          >
                            <DataListCell
                              primary={parent.name}
                              secondary={`Code: ${parent.code}`}
                            />
                            <DataListCell
                              primary={
                                children.length > 0
                                  ? `${children.length} Sub-Department${children.length === 1 ? "" : "s"}`
                                  : "None added"
                              }
                              secondary={
                                children.length > 0
                                  ? children.map((c) => c.name).join(", ")
                                  : "Parent department"
                              }
                            />
                            <div>
                              <DataListStatusBadge
                                tone="success"
                                label="Active"
                              />
                            </div>
                            <DataListActionsMenu
                              items={
                                rbac.permissions.departments.manage
                                  ? [
                                      {
                                        label: isAddingSub
                                          ? "Cancel Sub-Depts"
                                          : "+ Sub-Depts",
                                        tone: "primary",
                                        onClick: () =>
                                          openSubDeptEditor(parent.id),
                                      },
                                      {
                                        label: "Configure",
                                        onClick: () => startEditDept(parent),
                                      },
                                      {
                                        label: "Delete",
                                        tone: "danger",
                                        onClick: () =>
                                          setConfirmDeleteDept(parent),
                                      },
                                    ]
                                  : []
                              }
                            />
                          </DataListRow>
                        );
                      })}
                    </DataListBody>
                  );
                })()}
              </DataListContainer>

              <DataListPagination
                pagination={deptPagination}
                onPageChange={setDeptPage}
                onPageSizeChange={(size) => {
                  setDeptPageSize(size);
                  setDeptPage(1);
                }}
                loading={deptFetching}
              />

              {/* Add Department Modal */}
              <ActionModal
                open={showAddDeptModal && rbac.permissions.departments.manage}
                title="Add Institute Department"
                subtitle="Create a parent department under your institute."
                maxWidthClass="max-w-md"
                onClose={() => setShowAddDeptModal(false)}
              >
                <form onSubmit={handleAddDepartment} className="space-y-4">
                  <div>
                    <label htmlFor="field-instituteworkspace-2408" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                      Department Code
                    </label>
                    <input id="field-instituteworkspace-2408"
                      type="text"
                      required
                      value={deptCode}
                      onChange={(e) =>
                        setDeptCode(e.target.value.toUpperCase())
                      }
                      placeholder="Code (e.g. ENG)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="field-instituteworkspace-2423" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                      Department Name
                    </label>
                    <input id="field-instituteworkspace-2423"
                      type="text"
                      required
                      value={deptName}
                      onChange={(e) => setDeptName(e.target.value)}
                      placeholder="Department Name (e.g. School of Engineering)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowAddDeptModal(false)}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600"
                    >
                      Add Department
                    </button>
                  </div>
                </form>
              </ActionModal>

              {/* Configure Department Modal */}
              <ActionModal
                open={
                  editingDeptModal !== null &&
                  rbac.permissions.departments.manage
                }
                title="Configure Department"
                maxWidthClass="max-w-md"
                onClose={() => setEditingDeptModal(null)}
              >
                <form onSubmit={handleSaveDeptModal} className="space-y-4">
                  <div>
                    <label htmlFor="field-instituteworkspace-2465" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                      Department Code
                    </label>
                    <input id="field-instituteworkspace-2465"
                      type="text"
                      required
                      value={editDeptCode}
                      onChange={(e) =>
                        setEditDeptCode(e.target.value.toUpperCase())
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="field-instituteworkspace-2479" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                      Department Name
                    </label>
                    <input id="field-instituteworkspace-2479"
                      type="text"
                      required
                      value={editDeptName}
                      onChange={(e) => setEditDeptName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setEditingDeptModal(null)}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingDeptModal}
                      className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600"
                    >
                      {savingDeptModal ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </form>
              </ActionModal>

              <ConfirmDeleteModal
                open={confirmDeleteDept !== null}
                title="Delete Department"
                itemName={
                  confirmDeleteDept
                    ? `${confirmDeleteDept.name} (${confirmDeleteDept.code})`
                    : ""
                }
                warningMessage="Deleting this department permanently removes it and all nested sub-departments (fails if courses are still assigned to them)."
                busy={deletingDept}
                onCancel={() => setConfirmDeleteDept(null)}
                onConfirm={() => void handleConfirmDeleteDept()}
              />
            </DataListShell>
          )}

          {currentTab === "COURSES" && rbac.permissions.courses.view && (
            <InstituteCoursesSection
              instituteShortTag={institute.shortTag}
              departments={departments}
              allDepartments={allDepartments}
              courses={courses}
              courseSubjects={courseSubjects}
              masterCourses={masterCourses}
              canManageCourses={rbac.permissions.courses.manage}
              onReload={loadData}
              onError={setError}
            />
          )}

          {currentTab === "MEMBERS" && rbac.permissions.members.view && (
            <InstituteMembersSection
              members={members}
              invitations={invitations}
              joinRequests={joinRequests}
              roles={roles}
              allDepartments={allDepartments}
              canManageMembers={rbac.permissions.members.manage}
              isSuperAdmin={rbac.isSuperAdmin && rbac.accessLevel === "SUPER_ADMIN"}
              canManageRoles={
                rbac.isSuperAdmin ||
                rbac.accessLevel === "VC_REGISTRAR" ||
                rbac.permissions.rolesAccess.manage
              }
              onReload={loadData}
              onError={setError}
              onNavigateToRoles={() => setActiveTab("ROLES_ACCESS")}
              division={membersDivision}
              onDivisionChange={setMembersDivision}
            />
          )}

          {currentTab === "REFERRED_STUDENTS" &&
            rbac.permissions.referredStudents.view && (
              <InstituteReferredStudentsSection
                students={referredStudents}
                canManage={rbac.permissions.referredStudents.manage}
                extendingOfferId={extendingOfferId}
                onExtendOffer={handleExtendOffer}
              />
            )}

          {currentTab === "ROLES_ACCESS" &&
            rbac.permissions.rolesAccess.view && (
              <InstituteRolesSection
                roles={roles}
                members={members}
                allDepartments={allDepartments}
                canManageRoles={
                  rbac.isSuperAdmin ||
                  rbac.accessLevel === "VC_REGISTRAR" ||
                  rbac.permissions.rolesAccess.manage
                }
                onReload={loadData}
                onError={setError}
              />
            )}

          {currentTab === "INSTITUTE_PROFILE" && (
            <InstituteProfileSection
              institute={institute}
              courses={courses}
              scholarships={scholarships}
              canEdit={
                rbac.isSuperAdmin ||
                rbac.accessLevel === "VC_REGISTRAR" ||
                rbac.permissions.departments.manage
              }
              onReload={loadData}
              onError={setError}
            />
          )}

          {currentTab === "SESSIONS" &&
            (rbac.isSuperAdmin ||
              rbac.accessLevel === "VC_REGISTRAR" ||
              (rbac.permissions.sessions?.view ?? false)) && (
              <PortalSessionsSection
                portal="INSTITUTE"
                endpoint="/api/institute/sessions"
                canManage={
                  rbac.isSuperAdmin ||
                  rbac.accessLevel === "VC_REGISTRAR" ||
                  (rbac.permissions.sessions?.manage ?? false)
                }
              />
            )}

          {currentTab === "ACTIVITY" &&
            (rbac.permissions.activity?.view ?? false) && (
              <InstituteActivitySection
                activities={activities}
                departments={departments}
                allDepartments={allDepartments}
                onRefresh={loadData}
              />
            )}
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
      </div>
    </div>
  );
}
