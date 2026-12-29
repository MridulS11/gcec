"use client";

import { useCallback, useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import {
  sanitizeDecimalInput,
  sanitizeIntegerInput,
} from "@/lib/numeric-input";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";
import { ActionModal, ConfirmDeleteModal } from "./ActionModal";
import { CourseMapperModal } from "./CourseMapperModal";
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
  DataListStatusBadge,
} from "./DataList";

export interface CourseDepartmentItem {
  id: number;
  parentDepartmentId: number | null;
  code: string;
  name: string;
}

export interface MasterCourseItem {
  id: number;
  code: string;
  name: string;
  level: string;
}

export interface CourseRecord {
  id: number;
  courseId: string;
  courseCode: string;
  title: string;
  masterCourseId?: number | null;
  hasSpecialization?: boolean;
  specializationName?: string | null;
  instituteDepartmentId: number;
  startYear?: number;
  durationYears: number;
  termType: "SEMESTER" | "TRIMESTER";
  feeAmount?: number | null;
  feeCurrency?: string | null;
  isActive?: boolean;
}

export interface CourseSubjectRecord {
  id: number;
  courseId: number;
  yearNumber: number;
  termNumber: number;
  subjectCode: string | null;
  subjectName: string;
  credits: number;
  weeklyTheoryCount: number;
  weeklyLabCount: number;
  topics: string[];
}

function formatOrdinalYear(n: number): string {
  if (n === 1) return "1st Year";
  if (n === 2) return "2nd Year";
  if (n === 3) return "3rd Year";
  return `${n}th Year`;
}

export function InstituteCoursesSection({
  instituteShortTag,
  departments,
  allDepartments,
  courses,
  courseSubjects,
  masterCourses,
  canManageCourses,
  onReload,
  onError,
}: {
  instituteShortTag: string;
  departments: CourseDepartmentItem[];
  allDepartments: CourseDepartmentItem[];
  courses: CourseRecord[];
  courseSubjects: CourseSubjectRecord[];
  masterCourses: MasterCourseItem[];
  canManageCourses: boolean;
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
}) {
  // Add Course State
  const [showAddCourseModal, setShowAddCourseModal] = useState(false);
  const [courseSearch, setCourseSearch] = useState("");
  const debouncedSearch = useDebouncedValue(courseSearch, 250);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pagedCourses, setPagedCourses] = useState<CourseRecord[]>(courses);
  const [pagedSubjects, setPagedSubjects] =
    useState<CourseSubjectRecord[]>(courseSubjects);
  const [pagination, setPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 10, courses.length),
  );
  const [fetchingPage, setFetchingPage] = useState(false);
  const [courseParentDeptId, setCourseParentDeptId] = useState<number>(0);
  const [courseSubDeptId, setCourseSubDeptId] = useState<number>(0);
  const [selectedMasterCourseId, setSelectedMasterCourseId] =
    useState<number>(0);
  const [hasSpecialization, setHasSpecialization] = useState(false);
  const [specializationName, setSpecializationName] = useState("");
  const [startYear, setStartYear] = useState<number>(2026);
  const [durationYears, setDurationYears] = useState<number>(4);
  const [termType, setTermType] = useState<"SEMESTER" | "TRIMESTER">(
    "SEMESTER",
  );
  const [addFeeAmount, setAddFeeAmount] = useState<string>("");
  const [addFeeCurrency, setAddFeeCurrency] = useState<string>("USD");
  const [addingCourse, setAddingCourse] = useState(false);
  const [addCourseError, setAddCourseError] = useState<string | null>(null);
  const {
    fieldErrors: addCourseFieldErrors,
    scheduleValidation: scheduleAddCourseValidation,
    validateAll: validateAddCourseAll,
    clearErrors: clearAddCourseErrors,
  } = useDelayedFieldValidation<"specializationName" | "addFeeAmount">({
    specializationName: () => {
      if (!hasSpecialization) return undefined;
      if (specializationName.trim().length < 2) {
        return "Please enter a specialization name (at least 2 characters).";
      }
      return undefined;
    },
    addFeeAmount: () => {
      if (!addFeeAmount.trim()) return undefined;
      const num = Number(addFeeAmount);
      if (Number.isNaN(num) || num < 0) {
        return "Fees must be a valid non-negative number.";
      }
      return undefined;
    },
  });

  // Configure / Pause / Delete Course Modal State
  const [editingCourseModal, setEditingCourseModal] =
    useState<CourseRecord | null>(null);
  const [modalStartYear, setModalStartYear] = useState<number>(2026);
  const [modalDuration, setModalDuration] = useState<number>(4);
  const [modalTermType, setModalTermType] = useState<"SEMESTER" | "TRIMESTER">(
    "SEMESTER",
  );
  const [configSubTab, setConfigSubTab] = useState<"DURATION" | "FEES">(
    "DURATION",
  );
  const [modalFeeAmount, setModalFeeAmount] = useState<string>("");
  const [modalFeeCurrency, setModalFeeCurrency] = useState<string>("USD");
  const [savingCourseModal, setSavingCourseModal] = useState(false);
  const [busyCourseId, setBusyCourseId] = useState<number | null>(null);
  const [confirmDeleteCourse, setConfirmDeleteCourse] =
    useState<CourseRecord | null>(null);
  const [deletingCourse, setDeletingCourse] = useState(false);
  const [confirmDeleteSubjectItem, setConfirmDeleteSubjectItem] =
    useState<CourseSubjectRecord | null>(null);
  const [deletingSubject, setDeletingSubject] = useState(false);

  // Expanded Course Curriculum State
  const [expandedCourseId, setExpandedCourseId] = useState<number | null>(null);
  const [mapperCourse, setMapperCourse] = useState<CourseRecord | null>(null);
  const [selectedYear, setSelectedYear] = useState<number>(1);
  const [selectedTerm, setSelectedTerm] = useState<number>(1);

  // Edit Course Duration / Term Type State
  const [editDuration, setEditDuration] = useState<number>(4);
  const [editTermType, setEditTermType] = useState<"SEMESTER" | "TRIMESTER">(
    "SEMESTER",
  );
  const [savingCourseMeta, setSavingCourseMeta] = useState(false);

  // Add Subject State
  const [subjectCode, setSubjectCode] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [credits, setCredits] = useState<number>(4);
  const [weeklyTheoryCount, setWeeklyTheoryCount] = useState<number>(3);
  const [weeklyLabCount, setWeeklyLabCount] = useState<number>(2);
  const [topicsInput, setTopicsInput] = useState("");
  const [addingSubject, setAddingSubject] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Configure Subject Modal & View All Topics Modal
  const [editingSubjectModal, setEditingSubjectModal] = useState<{
    subject: CourseSubjectRecord;
    course: CourseRecord;
  } | null>(null);
  const [editSubYear, setEditSubYear] = useState<number>(1);
  const [editSubTerm, setEditSubTerm] = useState<number>(1);
  const [editSubCode, setEditSubCode] = useState("");
  const [editSubName, setEditSubName] = useState("");
  const [editSubCredits, setEditSubCredits] = useState<number>(4);
  const [editSubTheory, setEditSubTheory] = useState<number>(3);
  const [editSubLab, setEditSubLab] = useState<number>(0);
  const [editSubTopics, setEditSubTopics] = useState("");
  const [savingSubjectModal, setSavingSubjectModal] = useState(false);
  const [viewingTopicsModal, setViewingTopicsModal] = useState<{
    subject: CourseSubjectRecord;
    course: CourseRecord;
  } | null>(null);

  const parentDepartments = departments.filter((d) => !d.parentDepartmentId);
  const subDeptsByParent = new Map<number, CourseDepartmentItem[]>();
  for (const d of departments) {
    if (d.parentDepartmentId) {
      const list = subDeptsByParent.get(d.parentDepartmentId) ?? [];
      list.push(d);
      subDeptsByParent.set(d.parentDepartmentId, list);
    }
  }

  function formatDeptLabel(dept: CourseDepartmentItem): string {
    if (!dept.parentDepartmentId) return dept.name;
    const parent =
      allDepartments.find((p) => p.id === dept.parentDepartmentId) ??
      departments.find((p) => p.id === dept.parentDepartmentId);
    return parent ? `${parent.name} → ${dept.name}` : dept.name;
  }

  const courseParentOptions: CourseDepartmentItem[] = [];
  const seenParentIds = new Set<number>();
  for (const d of parentDepartments) {
    seenParentIds.add(d.id);
    courseParentOptions.push(d);
  }
  for (const d of departments) {
    if (d.parentDepartmentId && !seenParentIds.has(d.parentDepartmentId)) {
      const parent = allDepartments.find((p) => p.id === d.parentDepartmentId);
      if (parent) {
        seenParentIds.add(parent.id);
        courseParentOptions.push(parent);
      }
    }
  }

  const effectiveCourseParentId = courseParentOptions.some(
    (p) => p.id === courseParentDeptId,
  )
    ? courseParentDeptId
    : (courseParentOptions[0]?.id ?? 0);

  const availableCourseSubDepts =
    subDeptsByParent.get(effectiveCourseParentId) ?? [];
  const hasDirectParentAccess = parentDepartments.some(
    (p) => p.id === effectiveCourseParentId,
  );
  const effectiveCourseSubDeptValue =
    availableCourseSubDepts.length === 0
      ? 0
      : courseSubDeptId === -1 && hasDirectParentAccess
        ? -1
        : availableCourseSubDepts.some((s) => s.id === courseSubDeptId)
          ? courseSubDeptId
          : availableCourseSubDepts[0].id;

  const effectiveCourseDeptId =
    availableCourseSubDepts.length > 0 && effectiveCourseSubDeptValue > 0
      ? effectiveCourseSubDeptValue
      : effectiveCourseParentId;

  const effectiveMasterCourseId = masterCourses.some(
    (m) => m.id === selectedMasterCourseId,
  )
    ? selectedMasterCourseId
    : (masterCourses[0]?.id ?? 0);

  const selectedMasterCourse =
    masterCourses.find((m) => m.id === effectiveMasterCourseId) ?? null;

  const previewCourseCode = (() => {
    if (!selectedMasterCourse) return "COURSE";
    if (!hasSpecialization || !specializationName.trim()) {
      return selectedMasterCourse.code.toUpperCase();
    }
    const stop = new Set(["OF", "THE", "AND", "IN", "FOR", "WITH"]);
    const words = specializationName
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 0 && !stop.has(w));
    const suffix =
      words.length >= 2
        ? words
            .map((w) => w[0])
            .join("")
            .slice(0, 4)
        : (
            words[0] ||
            specializationName.toUpperCase().replace(/[^A-Z0-9]/g, "") ||
            "SP"
          ).slice(0, 3);
    return `${selectedMasterCourse.code}${suffix}`.slice(0, 12);
  })();

  const fetchCourses = useCallback(async () => {
    setFetchingPage(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (debouncedSearch.trim()) {
        params.set("q", debouncedSearch.trim());
      }
      const res = await fetch(`/api/institute/courses?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setPagedCourses(data.courses || []);
        setPagedSubjects(data.courseSubjects || []);
        if (data.pagination) setPagination(data.pagination);
      }
    } finally {
      setFetchingPage(false);
    }
  }, [page, pageSize, debouncedSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchCourses();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchCourses]);

  const refreshAllCourses = useCallback(async () => {
    await Promise.all([fetchCourses(), onReload()]);
  }, [fetchCourses, onReload]);

  async function handleAddCourse(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setAddCourseError(null);
    setSuccessMsg(null);
    if (!effectiveCourseDeptId) {
      const msg = "Please select a department or sub-department first.";
      setAddCourseError(msg);
      onError(msg);
      return;
    }
    if (!effectiveMasterCourseId) {
      const msg = "Please select a course from the standardized catalog.";
      setAddCourseError(msg);
      onError(msg);
      return;
    }
    const validation = validateAddCourseAll([
      "specializationName",
      "addFeeAmount",
    ]);
    if (!validation.valid) {
      const msg = validation.firstError || "Please fix the highlighted fields.";
      setAddCourseError(msg);
      onError(msg);
      return;
    }
    setAddingCourse(true);
    try {
      const res = await fetch("/api/institute/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          masterCourseId: effectiveMasterCourseId,
          hasSpecialization,
          specializationName: hasSpecialization
            ? specializationName.trim()
            : undefined,
          departmentId: effectiveCourseDeptId,
          startYear: Number(startYear),
          durationYears,
          termType,
          feeAmount:
            addFeeAmount.trim() !== "" && !Number.isNaN(Number(addFeeAmount))
              ? Number(addFeeAmount)
              : null,
          feeCurrency: addFeeCurrency,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to add course.";
        setAddCourseError(msg);
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setHasSpecialization(false);
      setSpecializationName("");
      setAddFeeAmount("");
      setAddFeeCurrency("USD");
      setAddCourseError(null);
      clearAddCourseErrors();
      setShowAddCourseModal(false);
      const courseMsg = `Added course ${data.course?.courseId || ""}.`;
      setSuccessMsg(courseMsg);
      showSnackbar(courseMsg);
      await refreshAllCourses();
    } finally {
      setAddingCourse(false);
    }
  }

  async function handleTogglePauseCourse(c: CourseRecord) {
    onError(null);
    setSuccessMsg(null);
    setBusyCourseId(c.id);
    const nextActive = c.isActive === false;
    try {
      const res = await fetch("/api/institute/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: c.id,
          action: "TOGGLE_PAUSE",
          isActive: nextActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update course status.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = nextActive
        ? `Resumed "${c.title}".`
        : `Paused "${c.title}".`;
      setSuccessMsg(msg);
      showSnackbar(msg, nextActive ? "success" : "info");
      await refreshAllCourses();
    } finally {
      setBusyCourseId(null);
    }
  }

  function openConfigureCourseModal(c: CourseRecord) {
    onError(null);
    setSuccessMsg(null);
    setEditingCourseModal(c);
    setConfigSubTab("DURATION");
    setModalStartYear(c.startYear ?? 2026);
    setModalDuration(c.durationYears || 4);
    setModalTermType(c.termType === "TRIMESTER" ? "TRIMESTER" : "SEMESTER");
    setModalFeeAmount(
      c.feeAmount !== null && c.feeAmount !== undefined
        ? String(c.feeAmount)
        : "",
    );
    setModalFeeCurrency(c.feeCurrency || "USD");
  }

  async function handleSaveCourseModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCourseModal) return;
    onError(null);
    setSuccessMsg(null);
    const trimmedFee = modalFeeAmount.trim();
    const parsedFee = trimmedFee === "" ? null : Number(trimmedFee);
    if (parsedFee !== null && (Number.isNaN(parsedFee) || parsedFee < 0)) {
      onError("Please enter a valid non-negative fee amount.");
      return;
    }
    setSavingCourseModal(true);
    try {
      const res = await fetch("/api/institute/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: editingCourseModal.id,
          action: "UPDATE",
          startYear: Number(modalStartYear),
          durationYears: Number(modalDuration),
          termType: modalTermType,
          feeAmount: parsedFee,
          feeCurrency: modalFeeCurrency,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update course configuration.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Updated course "${editingCourseModal.title}".`;
      setEditingCourseModal(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await refreshAllCourses();
    } finally {
      setSavingCourseModal(false);
    }
  }

  async function handleConfirmDeleteCourse() {
    if (!confirmDeleteCourse) return;
    onError(null);
    setSuccessMsg(null);
    setDeletingCourse(true);
    try {
      const res = await fetch(
        `/api/institute/courses?courseId=${confirmDeleteCourse.id}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete course.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      if (expandedCourseId === confirmDeleteCourse.id) {
        setExpandedCourseId(null);
      }
      const msg = `Deleted course "${confirmDeleteCourse.title}".`;
      setConfirmDeleteCourse(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await refreshAllCourses();
    } finally {
      setDeletingCourse(false);
    }
  }

  function toggleCourseCurriculum(c: CourseRecord) {
    onError(null);
    setSuccessMsg(null);
    if (expandedCourseId === c.id) {
      setExpandedCourseId(null);
      return;
    }
    setExpandedCourseId(c.id);
    setSelectedYear(1);
    setSelectedTerm(1);
    setEditDuration(c.durationYears || 4);
    setEditTermType(c.termType === "TRIMESTER" ? "TRIMESTER" : "SEMESTER");
  }

  async function handleUpdateCourseStructure(courseId: number) {
    onError(null);
    setSuccessMsg(null);
    setSavingCourseMeta(true);
    try {
      const res = await fetch("/api/institute/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          durationYears: editDuration,
          termType: editTermType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update course duration & term type.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      if (selectedYear > editDuration) setSelectedYear(1);
      if (editTermType === "SEMESTER" && selectedTerm > 2) setSelectedTerm(1);
      setSuccessMsg("Course duration & term structure updated.");
      showSnackbar("Course duration & term structure updated.");
      await refreshAllCourses();
    } finally {
      setSavingCourseMeta(false);
    }
  }

  async function handleAddSubject(
    e: React.FormEvent,
    course: CourseRecord,
    activeYear: number,
    activeTerm: number,
  ) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    const parsedTopics = topicsInput
      .split(/[\n,]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    setAddingSubject(true);
    try {
      const res = await fetch("/api/institute/course-subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          yearNumber: activeYear,
          termNumber: activeTerm,
          subjectCode: subjectCode.trim() || undefined,
          subjectName: subjectName.trim(),
          credits: Number(credits),
          weeklyTheoryCount: Number(weeklyTheoryCount),
          weeklyLabCount: Number(weeklyLabCount),
          topics: parsedTopics,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to add subject.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setSubjectCode("");
      setSubjectName("");
      setTopicsInput("");
      const subMsg = `Added subject "${data.subject?.subjectName || subjectName}" to ${formatOrdinalYear(activeYear)}, ${course.termType === "TRIMESTER" ? "Trimester" : "Semester"} ${activeTerm}.`;
      setSuccessMsg(subMsg);
      showSnackbar(subMsg);
      await refreshAllCourses();
    } finally {
      setAddingSubject(false);
    }
  }

  async function handleDeleteSubject(subjectId: number) {
    onError(null);
    setSuccessMsg(null);
    setDeletingSubject(true);
    try {
      const res = await fetch(
        `/api/institute/course-subjects?subjectId=${subjectId}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to delete subject.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setConfirmDeleteSubjectItem(null);
      setSuccessMsg("Subject removed from curriculum.");
      showSnackbar("Subject removed from curriculum.");
      await refreshAllCourses();
    } finally {
      setDeletingSubject(false);
    }
  }

  function openConfigureSubjectModal(
    subject: CourseSubjectRecord,
    course: CourseRecord,
  ) {
    onError(null);
    setSuccessMsg(null);
    setEditingSubjectModal({ subject, course });
    setEditSubYear(subject.yearNumber);
    setEditSubTerm(subject.termNumber);
    setEditSubCode(subject.subjectCode ?? "");
    setEditSubName(subject.subjectName);
    setEditSubCredits(subject.credits);
    setEditSubTheory(subject.weeklyTheoryCount);
    setEditSubLab(subject.weeklyLabCount);
    setEditSubTopics(
      Array.isArray(subject.topics) ? subject.topics.join(", ") : "",
    );
  }

  async function handleSaveSubjectModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSubjectModal) return;
    onError(null);
    setSuccessMsg(null);
    const parsedTopics = editSubTopics
      .split(/[\n,]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    setSavingSubjectModal(true);
    try {
      const res = await fetch("/api/institute/course-subjects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: editingSubjectModal.subject.id,
          yearNumber: Number(editSubYear),
          termNumber: Number(editSubTerm),
          subjectCode: editSubCode.trim() || null,
          subjectName: editSubName.trim(),
          credits: Number(editSubCredits),
          weeklyTheoryCount: Number(editSubTheory),
          weeklyLabCount: Number(editSubLab),
          topics: parsedTopics,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to update subject.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      const msg = `Updated subject "${data.subject?.subjectName || editSubName}".`;
      setEditingSubjectModal(null);
      setSuccessMsg(msg);
      showSnackbar(msg);
      await refreshAllCourses();
    } finally {
      setSavingSubjectModal(false);
    }
  }

  return (
    <div className="w-full ui-section p-5 sm:p-6">
      <div className="ui-head flex flex-wrap items-center gap-3">
        <div>
          <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Courses &amp; Curriculum ({pagination.total})
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Course IDs are automatically generated from your institute tag and
            start year (
            <code>{instituteShortTag}-&lt;COURSE&gt;-YY</code>). Configure start
            year, duration, pause status, and curriculum subjects.
          </p>
        </div>

        <div className="ui-actions">
          <DataListSearchInput
            value={courseSearch}
            onChange={(next) => {
              setCourseSearch(next);
              setPage(1);
            }}
            placeholder="Search courses, departments, start year..."
          />
          {canManageCourses && (
            <button
              type="button"
              onClick={() => {
                onError(null);
                setShowAddCourseModal(true);
              }}
              className="shrink-0 rounded-sm bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              + Add Course
            </button>
          )}
        </div>
      </div>

      {successMsg && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          {successMsg}
        </p>
      )}

      <div className="mt-5">
        <DataListContainer minWidthClass="min-w-[900px]">
          <DataListHeader columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.3fr)_135px_110px_100px_325px]">
            <DataListHeaderCell label="Course" sortable />
            <DataListHeaderCell label="Department" sortable />
            <DataListHeaderCell label="Start & Duration" sortable />
            <DataListHeaderCell label="Subjects" sortable />
            <DataListHeaderCell label="Status" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {pagedCourses.length === 0 ? (
            <DataListEmpty
              message={
                !debouncedSearch.trim()
                  ? "No courses added yet. Click '+ Add Course' to create your first course."
                  : "No courses match your search."
              }
            />
          ) : (
            <DataListBody>
              {pagedCourses.map((c) => {
                const dept =
                  allDepartments.find((d) => d.id === c.instituteDepartmentId) ??
                  departments.find((d) => d.id === c.instituteDepartmentId);
                const subjectsForCourse = pagedSubjects.filter(
                  (s) => s.courseId === c.id,
                );
                const isExpanded = expandedCourseId === c.id;
                const courseDuration = c.durationYears || 4;
                const courseTermType =
                  c.termType === "TRIMESTER" ? "TRIMESTER" : "SEMESTER";
                const maxTerms = courseTermType === "TRIMESTER" ? 3 : 2;
                const activeYear =
                  selectedYear <= courseDuration ? selectedYear : 1;
                const activeTerm = selectedTerm <= maxTerms ? selectedTerm : 1;
                const termLabel =
                  courseTermType === "TRIMESTER" ? "Trimester" : "Semester";
                const filteredSubjects = subjectsForCourse.filter(
                  (s) =>
                    s.yearNumber === activeYear && s.termNumber === activeTerm,
                );
                const isPaused = c.isActive === false;

                return (
                  <DataListRow
                    key={c.id}
                    columnsClass="grid-cols-[minmax(190px,2fr)_minmax(140px,1.3fr)_135px_110px_100px_325px]"
                    expandedContent={
                      isExpanded ? (
                        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                          {/* Duration & Term System Configuration */}
                          {canManageCourses && (
                            <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                              <div>
                                <label className="block text-xs font-bold text-slate-500">
                                  Course Duration
                                </label>
                                <select aria-label="Course Duration"
                                  value={editDuration}
                                  onChange={(e) =>
                                    setEditDuration(Number(e.target.value))
                                  }
                                  className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                                >
                                  {[1, 2, 3, 4, 5, 6].map((y) => (
                                    <option key={y} value={y}>
                                      {y} {y === 1 ? "Year" : "Years"}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-slate-500">
                                  Academic System
                                </label>
                                <select aria-label="Academic System"
                                  value={editTermType}
                                  onChange={(e) =>
                                    setEditTermType(
                                      e.target.value as "SEMESTER" | "TRIMESTER",
                                    )
                                  }
                                  className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                                >
                                  <option value="SEMESTER">
                                    Semester (2 per year)
                                  </option>
                                  <option value="TRIMESTER">
                                    Trimester (3 per year)
                                  </option>
                                </select>
                              </div>
                              <button
                                type="button"
                                disabled={savingCourseMeta}
                                onClick={() =>
                                  handleUpdateCourseStructure(c.id)
                                }
                                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-brand hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                {savingCourseMeta
                                  ? "Updating..."
                                  : "Update Duration / Term"}
                              </button>
                            </div>
                          )}

                          {/* Year Tabs (1st Year .. Duration) */}
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="mr-1 text-xs font-bold text-slate-400">
                                Year:
                              </span>
                              {Array.from(
                                { length: courseDuration },
                                (_, i) => i + 1,
                              ).map((yr) => {
                                const yrCount = subjectsForCourse.filter(
                                  (s) => s.yearNumber === yr,
                                ).length;
                                return (
                                  <button
                                    key={yr}
                                    type="button"
                                    onClick={() => setSelectedYear(yr)}
                                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                                      activeYear === yr
                                        ? "bg-brand text-white"
                                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                                    }`}
                                  >
                                    {formatOrdinalYear(yr)} ({yrCount})
                                  </button>
                                );
                              })}
                            </div>

                            {/* Semester / Trimester Tabs */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="mr-1 text-xs font-bold text-slate-400">
                                {termLabel}:
                              </span>
                              {Array.from(
                                { length: maxTerms },
                                (_, i) => i + 1,
                              ).map((tm) => {
                                const tmCount = subjectsForCourse.filter(
                                  (s) =>
                                    s.yearNumber === activeYear &&
                                    s.termNumber === tm,
                                ).length;
                                return (
                                  <button
                                    key={tm}
                                    type="button"
                                    onClick={() => setSelectedTerm(tm)}
                                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                                      activeTerm === tm
                                        ? "bg-amber-400 text-slate-950"
                                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    }`}
                                  >
                                    {termLabel} {tm} ({tmCount})
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Add Subject Form for Selected Year & Term */}
                          {canManageCourses && (
                            <form
                              onSubmit={(e) =>
                                handleAddSubject(e, c, activeYear, activeTerm)
                              }
                              className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/30 p-3.5 dark:border-blue-800/60 dark:bg-blue-950/20"
                            >
                              <p className="text-xs font-bold text-brand dark:text-slate-200">
                                Add Subject · {formatOrdinalYear(activeYear)} ·{" "}
                                {termLabel} {activeTerm}
                              </p>

                              <div className="grid gap-2.5 sm:grid-cols-3">
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                    Subject Code (Optional)
                                  </label>
                                  <input aria-label="Subject Code (Optional)"
                                    type="text"
                                    value={subjectCode}
                                    onChange={(e) =>
                                      setSubjectCode(
                                        e.target.value.toUpperCase(),
                                      )
                                    }
                                    placeholder="e.g. AI101"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                    Subject Name
                                  </label>
                                  <input aria-label="Subject Name"
                                    type="text"
                                    required
                                    value={subjectName}
                                    onChange={(e) =>
                                      setSubjectName(e.target.value)
                                    }
                                    placeholder="e.g. Foundations of Artificial Intelligence"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                              </div>

                              <div className="grid gap-2.5 sm:grid-cols-3">
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                    Credits
                                  </label>
                                  <input aria-label="Credits"
                                    type="text"
                                    inputMode="decimal"
                                    required
                                    value={credits === 0 ? "" : String(credits)}
                                    onChange={(e) => {
                                      const v = sanitizeDecimalInput(e.target.value);
                                      setCredits(v === "" ? 0 : Number(v));
                                    }}
                                    placeholder="0"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                    Weekly Theory Classes
                                  </label>
                                  <input aria-label="Weekly Theory Classes"
                                    type="text"
                                    inputMode="decimal"
                                    required
                                    value={
                                      weeklyTheoryCount === 0
                                        ? ""
                                        : String(weeklyTheoryCount)
                                    }
                                    onChange={(e) => {
                                      const v = sanitizeDecimalInput(e.target.value);
                                      setWeeklyTheoryCount(
                                        v === "" ? 0 : Number(v),
                                      );
                                    }}
                                    placeholder="0"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                    Weekly Labs Count
                                  </label>
                                  <input aria-label="Weekly Labs Count"
                                    type="text"
                                    inputMode="decimal"
                                    required
                                    value={
                                      weeklyLabCount === 0
                                        ? ""
                                        : String(weeklyLabCount)
                                    }
                                    onChange={(e) => {
                                      const v = sanitizeDecimalInput(e.target.value);
                                      setWeeklyLabCount(
                                        v === "" ? 0 : Number(v),
                                      );
                                    }}
                                    placeholder="0"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                                  Topics (comma or newline separated)
                                </label>
                                <textarea aria-label="Topics (comma or newline separated)"
                                  rows={2}
                                  value={topicsInput}
                                  onChange={(e) =>
                                    setTopicsInput(e.target.value)
                                  }
                                  placeholder="e.g. Search Algorithms, Knowledge Representation, Neural Networks"
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                />
                              </div>

                              <button
                                type="submit"
                                disabled={addingSubject}
                                className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600"
                              >
                                {addingSubject
                                  ? "Adding Subject..."
                                  : "Add Subject"}
                              </button>
                            </form>
                          )}

                          {/* Subjects List for Selected Year & Term */}
                          <div>
                            <p className="mb-2 text-xs font-bold text-slate-400">
                              Subjects in {formatOrdinalYear(activeYear)} ·{" "}
                              {termLabel} {activeTerm} (
                              {filteredSubjects.length})
                            </p>
                            <DataListContainer minWidthClass="min-w-[640px]">
                              <DataListHeader columnsClass="grid-cols-[minmax(180px,2fr)_140px_minmax(170px,1.7fr)_160px]">
                                <DataListHeaderCell label="Subject" sortable />
                                <DataListHeaderCell label="Schedule" sortable />
                                <DataListHeaderCell label="Topics" />
                                <DataListHeaderCell label="Actions" alignRight />
                              </DataListHeader>

                              {filteredSubjects.length === 0 ? (
                                <DataListEmpty
                                  message={`No subjects added for ${formatOrdinalYear(activeYear)} · ${termLabel} ${activeTerm} yet.`}
                                />
                              ) : (
                                <DataListBody>
                                  {filteredSubjects.map((sub) => {
                                    const allTopics = Array.isArray(sub.topics)
                                      ? sub.topics
                                      : [];
                                    const topicPreview =
                                      allTopics.length > 3
                                        ? `${allTopics.slice(0, 3).join(", ")}...`
                                        : allTopics.join(", ");

                                    return (
                                      <DataListRow
                                        key={sub.id}
                                        columnsClass="grid-cols-[minmax(180px,2fr)_140px_minmax(170px,1.7fr)_160px]"
                                      >
                                        <DataListCell
                                          primary={sub.subjectName}
                                          secondary={`${sub.subjectCode ? `${sub.subjectCode} · ` : ""}${sub.credits} Credits`}
                                        />
                                        <DataListCell
                                          primary={`${sub.weeklyTheoryCount} Theory / wk`}
                                          secondary={`${sub.weeklyLabCount} Labs / wk`}
                                        />
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                              {allTopics.length > 0
                                                ? `${allTopics.length} topic${allTopics.length === 1 ? "" : "s"}`
                                                : "No topics"}
                                            </span>
                                            {allTopics.length > 0 && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setViewingTopicsModal({
                                                    subject: sub,
                                                    course: c,
                                                  })
                                                }
                                                className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                                              >
                                                View all
                                              </button>
                                            )}
                                          </div>
                                          {allTopics.length > 0 && (
                                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                              {topicPreview}
                                            </p>
                                          )}
                                        </div>
                                        <DataListActionsMenu
                                          emptyLabel="—"
                                          items={
                                            canManageCourses
                                              ? [
                                                  {
                                                    label: "Configure",
                                                    onClick: () =>
                                                      openConfigureSubjectModal(
                                                        sub,
                                                        c,
                                                      ),
                                                  },
                                                  {
                                                    label: "Remove",
                                                    tone: "danger",
                                                    onClick: () =>
                                                      setConfirmDeleteSubjectItem(
                                                        sub,
                                                      ),
                                                  },
                                                ]
                                              : []
                                          }
                                        />
                                      </DataListRow>
                                    );
                                  })}
                                </DataListBody>
                              )}
                            </DataListContainer>
                          </div>
                        </div>
                      ) : undefined
                    }
                  >
                    <DataListCell
                      primary={c.title}
                      secondary={c.courseId}
                    />
                    <DataListCell
                      primary={dept ? formatDeptLabel(dept) : "Unassigned"}
                      secondary={c.courseCode}
                    />
                    <DataListCell
                      primary={`Starts ${c.startYear ?? 2026}`}
                      secondary={`${courseDuration} ${courseDuration === 1 ? "Yr" : "Yrs"} · ${termLabel}${c.feeAmount !== null && c.feeAmount !== undefined ? ` · ${c.feeCurrency || "USD"} ${Number(c.feeAmount).toLocaleString()}/${c.termType === "TRIMESTER" ? "tri" : "sem"}` : ""}`}
                    />
                    <div>
                      <DataListStatusBadge
                        tone="info"
                        label={`${subjectsForCourse.length} subject${subjectsForCourse.length === 1 ? "" : "s"}`}
                      />
                    </div>
                    <div>
                      <DataListStatusBadge
                        tone={isPaused ? "warning" : "success"}
                        label={isPaused ? "Paused" : "Active"}
                      />
                    </div>
                    <DataListActionsMenu
                      items={[
                        {
                          label: "Course Mapper",
                          tone: "primary",
                          onClick: () => {
                            onError(null);
                            setMapperCourse(c);
                          },
                        },
                        {
                          label: isExpanded ? "Close Subjects" : "Subjects",
                          onClick: () => toggleCourseCurriculum(c),
                        },
                        {
                          label:
                            busyCourseId === c.id
                              ? "..."
                              : isPaused
                                ? "Resume"
                                : "Pause",
                          tone: isPaused ? "success" : "warning",
                          disabled: busyCourseId === c.id,
                          hidden: !canManageCourses,
                          onClick: () => handleTogglePauseCourse(c),
                        },
                        {
                          label: "Configure",
                          hidden: !canManageCourses,
                          onClick: () => openConfigureCourseModal(c),
                        },
                        {
                          label: "Delete",
                          tone: "danger",
                          hidden: !canManageCourses,
                          onClick: () => setConfirmDeleteCourse(c),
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
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          loading={fetchingPage}
        />
      </div>

      {/* Add Course Modal */}
      <ActionModal
        open={showAddCourseModal && canManageCourses}
        title="Add Course to Institute"
        subtitle={`Auto-generates Course ID: ${instituteShortTag}-${previewCourseCode}-${String(startYear).slice(-2)}`}
        maxWidthClass="max-w-2xl"
        onClose={() => {
          setAddCourseError(null);
          clearAddCourseErrors();
          setShowAddCourseModal(false);
        }}
      >
        <form onSubmit={handleAddCourse} noValidate className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="field-institutecoursessection-1279" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Department
              </label>
              <select id="field-institutecoursessection-1279"
                value={effectiveCourseParentId}
                onChange={(e) => {
                  setCourseParentDeptId(Number(e.target.value));
                  setCourseSubDeptId(0);
                }}
                disabled={courseParentOptions.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {courseParentOptions.length === 0 ? (
                  <option value={0}>Add a department first</option>
                ) : (
                  courseParentOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="field-institutecoursessection-1304" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Sub-Department
              </label>
              <select id="field-institutecoursessection-1304"
                value={effectiveCourseSubDeptValue}
                onChange={(e) => setCourseSubDeptId(Number(e.target.value))}
                disabled={availableCourseSubDepts.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-50 disabled:text-slate-400 dark:border-slate-700 dark:bg-slate-900"
              >
                {availableCourseSubDepts.length === 0 ? (
                  <option value={0}>
                    No sub-departments (uses parent department)
                  </option>
                ) : (
                  <>
                    {availableCourseSubDepts.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name} ({sub.code})
                      </option>
                    ))}
                    {hasDirectParentAccess && (
                      <option value={-1}>
                        Parent Department Only (No Sub-Dept)
                      </option>
                    )}
                  </>
                )}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Course (Standardized Catalog)
              </label>
              <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                Preview: {instituteShortTag}-{previewCourseCode}-
                {String(startYear).slice(-2)}
              </span>
            </div>
            <select aria-label="Course from the standardized catalog"
              value={effectiveMasterCourseId}
              onChange={(e) =>
                setSelectedMasterCourseId(Number(e.target.value))
              }
              disabled={masterCourses.length === 0}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {masterCourses.length === 0 ? (
                <option value={0}>No catalog courses available</option>
              ) : (
                masterCourses.map((mc) => (
                  <option key={mc.id} value={mc.id}>
                    {mc.name} ({mc.code})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="field-institutecoursessection-1367" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Start Year
              </label>
              <input id="field-institutecoursessection-1367"
                type="text"
                inputMode="numeric"
                required
                maxLength={4}
                value={startYear === 0 ? "" : String(startYear)}
                onChange={(e) => {
                  const v = sanitizeIntegerInput(e.target.value).slice(0, 4);
                  setStartYear(v === "" ? 0 : Number(v));
                }}
                placeholder="e.g. 2026"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="field-institutecoursessection-1385" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Duration
              </label>
              <select id="field-institutecoursessection-1385"
                value={durationYears}
                onChange={(e) => setDurationYears(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {[1, 2, 3, 4, 5, 6].map((y) => (
                  <option key={y} value={y}>
                    {y} {y === 1 ? "Year" : "Years"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="field-institutecoursessection-1401" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Term Type
              </label>
              <select id="field-institutecoursessection-1401"
                value={termType}
                onChange={(e) =>
                  setTermType(e.target.value as "SEMESTER" | "TRIMESTER")
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="SEMESTER">Semester</option>
                <option value="TRIMESTER">Trimester</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
            <div>
              <label htmlFor="field-institutecoursessection-1419" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Currency
              </label>
              <select id="field-institutecoursessection-1419"
                value={addFeeCurrency}
                onChange={(e) => setAddFeeCurrency(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="USD">USD ($)</option>
                <option value="INR">INR (₹)</option>
                <option value="GBP">GBP (£)</option>
                <option value="EUR">EUR (€)</option>
                <option value="CAD">CAD (CA$)</option>
                <option value="AUD">AUD (A$)</option>
                <option value="SGD">SGD (S$)</option>
                <option value="AED">AED</option>
              </select>
            </div>
            <div>
              <label htmlFor="field-institutecoursessection-1438" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Fees per {termType === "TRIMESTER" ? "Trimester" : "Semester"} (Optional)
              </label>
              <input id="field-institutecoursessection-1438"
                type="text"
                inputMode="decimal"
                value={addFeeAmount}
                onChange={(e) => {
                  setAddFeeAmount(sanitizeDecimalInput(e.target.value));
                  if (addCourseError) setAddCourseError(null);
                  scheduleAddCourseValidation("addFeeAmount");
                }}
                placeholder="e.g. 4500"
                className={`w-full rounded-lg border bg-white px-3 py-2 text-xs dark:bg-slate-900 ${
                  addCourseFieldErrors.addFeeAmount
                    ? "border-red-500 ring-1 ring-red-500/30"
                    : "border-slate-300 dark:border-slate-700"
                }`}
              />
              {addCourseFieldErrors.addFeeAmount && (
                <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                  {addCourseFieldErrors.addFeeAmount}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
              <input
                type="checkbox"
                checked={hasSpecialization}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setHasSpecialization(checked);
                  if (!checked) setSpecializationName("");
                }}
                className="accent-brand"
              />
              <span>Add Specialization</span>
            </label>

            {hasSpecialization && (
              <div>
                <label htmlFor="field-institutecoursessection-1482" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Specialization Name
                </label>
                <input id="field-institutecoursessection-1482"
                  type="text"
                  required
                  value={specializationName}
                  onChange={(e) => {
                    setSpecializationName(e.target.value);
                    if (addCourseError) setAddCourseError(null);
                    scheduleAddCourseValidation("specializationName");
                  }}
                  placeholder="e.g. Artificial Intelligence, Data Science, Organic Chemistry"
                  className={`w-full rounded-lg border bg-white px-3 py-2 text-xs dark:bg-slate-900 ${
                    addCourseFieldErrors.specializationName
                      ? "border-red-500 ring-1 ring-red-500/30"
                      : "border-slate-300 dark:border-slate-700"
                  }`}
                />
                {addCourseFieldErrors.specializationName && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                    {addCourseFieldErrors.specializationName}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAddCourseModal(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={courseParentOptions.length === 0 || addingCourse}
              className="rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {addingCourse ? "Adding Course..." : "Add Course"}
            </button>
          </div>
          {addCourseError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {addCourseError}
            </p>
          )}
        </form>
      </ActionModal>

      {/* Configure Course Modal (Duration & Fees subsections) */}
      <ActionModal
        open={editingCourseModal !== null && canManageCourses}
        title="Configure Course"
        subtitle={
          editingCourseModal
            ? `${editingCourseModal.title} (${editingCourseModal.courseId})`
            : undefined
        }
        maxWidthClass="max-w-lg"
        onClose={() => setEditingCourseModal(null)}
      >
        <form onSubmit={handleSaveCourseModal} className="space-y-4">
          <div
            role="tablist"
            aria-label="Configure Course Subsections"
            className="ui-tabs grid grid-cols-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={configSubTab === "DURATION"}
              onClick={() => setConfigSubTab("DURATION")}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                configSubTab === "DURATION"
                  ? "bg-brand text-white shadow-2xs dark:bg-blue-600"
                  : "text-slate-600 hover:text-brand dark:text-slate-300"
              }`}
            >
              Duration
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={configSubTab === "FEES"}
              onClick={() => setConfigSubTab("FEES")}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                configSubTab === "FEES"
                  ? "bg-brand text-white shadow-2xs dark:bg-blue-600"
                  : "text-slate-600 hover:text-brand dark:text-slate-300"
              }`}
            >
              Fees (per {modalTermType === "TRIMESTER" ? "Tri" : "Sem"})
            </button>
          </div>

          {configSubTab === "DURATION" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="field-institutecoursessection-1583" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Start Year
                </label>
                <input id="field-institutecoursessection-1583"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  value={modalStartYear === 0 ? "" : String(modalStartYear)}
                  onChange={(e) => {
                    const v = sanitizeIntegerInput(e.target.value).slice(0, 4);
                    setModalStartYear(v === "" ? 0 : Number(v));
                  }}
                  placeholder="e.g. 2026"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label htmlFor="field-institutecoursessection-1601" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Duration
                </label>
                <select id="field-institutecoursessection-1601"
                  value={modalDuration}
                  onChange={(e) => setModalDuration(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  {[1, 2, 3, 4, 5, 6].map((y) => (
                    <option key={y} value={y}>
                      {y} {y === 1 ? "Year" : "Years"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="field-institutecoursessection-1617" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Term Type
                </label>
                <select id="field-institutecoursessection-1617"
                  value={modalTermType}
                  onChange={(e) =>
                    setModalTermType(e.target.value as "SEMESTER" | "TRIMESTER")
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="SEMESTER">Semester</option>
                  <option value="TRIMESTER">Trimester</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="field-institutecoursessection-1636" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                    Currency
                  </label>
                  <select id="field-institutecoursessection-1636"
                    value={modalFeeCurrency}
                    onChange={(e) => setModalFeeCurrency(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                  >
                    {[
                      "USD",
                      "INR",
                      "EUR",
                      "GBP",
                      "CAD",
                      "AUD",
                      "SGD",
                      "AED",
                      "JPY",
                      "NPR",
                      "BDT",
                    ].map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="field-institutecoursessection-1664" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                    Fee per{" "}
                    {modalTermType === "TRIMESTER" ? "Trimester" : "Semester"}
                  </label>
                  <input id="field-institutecoursessection-1664"
                    type="text"
                    inputMode="decimal"
                    value={modalFeeAmount}
                    onChange={(e) =>
                      setModalFeeAmount(sanitizeDecimalInput(e.target.value))
                    }
                    placeholder={`e.g. 4500 (${modalFeeCurrency})`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>

              {modalFeeAmount.trim() !== "" &&
                Number.isFinite(Number(modalFeeAmount)) &&
                Number(modalFeeAmount) >= 0 && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 dark:border-blue-800/60 dark:bg-blue-950/30 dark:text-blue-200">
                    <span className="font-semibold">
                      Estimated Total Program Tuition:
                    </span>{" "}
                    {modalFeeCurrency}{" "}
                    {(
                      Number(modalFeeAmount) *
                      modalDuration *
                      (modalTermType === "TRIMESTER" ? 3 : 2)
                    ).toLocaleString()}{" "}
                    <span className="text-xs opacity-80">
                      ({modalDuration * (modalTermType === "TRIMESTER" ? 3 : 2)}{" "}
                      {modalTermType === "TRIMESTER"
                        ? "trimesters"
                        : "semesters"}
                      )
                    </span>
                  </div>
                )}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditingCourseModal(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCourseModal}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {savingCourseModal ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </ActionModal>

      <ConfirmDeleteModal
        open={confirmDeleteCourse !== null}
        title="Delete Course"
        itemName={
          confirmDeleteCourse
            ? `${confirmDeleteCourse.title} (${confirmDeleteCourse.courseId})`
            : ""
        }
        warningMessage="Deleting this course permanently removes all configured curriculum subjects under it. Consider pausing the course if intake is only temporarily halted."
        busy={deletingCourse}
        onCancel={() => setConfirmDeleteCourse(null)}
        onConfirm={() => void handleConfirmDeleteCourse()}
      />

      <ConfirmDeleteModal
        open={confirmDeleteSubjectItem !== null}
        title="Remove Subject"
        itemName={confirmDeleteSubjectItem?.subjectName || ""}
        warningMessage="Removing this subject deletes its credits, schedule, and syllabus topics from this course term."
        busy={deletingSubject}
        confirmLabel="Remove Subject"
        onCancel={() => setConfirmDeleteSubjectItem(null)}
        onConfirm={() => {
          if (confirmDeleteSubjectItem) {
            void handleDeleteSubject(confirmDeleteSubjectItem.id);
          }
        }}
      />

      <CourseMapperModal
        open={mapperCourse !== null}
        course={mapperCourse}
        canManage={canManageCourses}
        onClose={() => setMapperCourse(null)}
        onIngested={refreshAllCourses}
      />

      {/* Configure Subject Modal */}
      <ActionModal
        open={editingSubjectModal !== null && canManageCourses}
        title="Configure Subject"
        subtitle={
          editingSubjectModal
            ? `${editingSubjectModal.course.title} (${editingSubjectModal.course.courseId})`
            : ""
        }
        maxWidthClass="max-w-xl"
        onClose={() => setEditingSubjectModal(null)}
      >
        {editingSubjectModal && (
          <form onSubmit={handleSaveSubjectModal} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="field-institutecoursessection-1778" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Year
                </label>
                <select id="field-institutecoursessection-1778"
                  value={editSubYear}
                  onChange={(e) => setEditSubYear(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  {Array.from(
                    { length: editingSubjectModal.course.durationYears || 4 },
                    (_, i) => i + 1,
                  ).map((yr) => (
                    <option key={yr} value={yr}>
                      {formatOrdinalYear(yr)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="field-institutecoursessection-1797" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  {editingSubjectModal.course.termType === "TRIMESTER"
                    ? "Trimester"
                    : "Semester"}
                </label>
                <select id="field-institutecoursessection-1797"
                  value={editSubTerm}
                  onChange={(e) => setEditSubTerm(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  {Array.from(
                    {
                      length:
                        editingSubjectModal.course.termType === "TRIMESTER"
                          ? 3
                          : 2,
                    },
                    (_, i) => i + 1,
                  ).map((tm) => (
                    <option key={tm} value={tm}>
                      {editingSubjectModal.course.termType === "TRIMESTER"
                        ? "Trimester"
                        : "Semester"}{" "}
                      {tm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="field-institutecoursessection-1829" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Subject Code
                </label>
                <input id="field-institutecoursessection-1829"
                  type="text"
                  maxLength={24}
                  value={editSubCode}
                  onChange={(e) => setEditSubCode(e.target.value.toUpperCase())}
                  placeholder="e.g. AI101"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="field-institutecoursessection-1842" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Subject Name
                </label>
                <input id="field-institutecoursessection-1842"
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={editSubName}
                  onChange={(e) => setEditSubName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="field-institutecoursessection-1859" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Credits
                </label>
                <input id="field-institutecoursessection-1859"
                  type="text"
                  inputMode="decimal"
                  required
                  value={editSubCredits === 0 ? "" : String(editSubCredits)}
                  onChange={(e) => {
                    const v = sanitizeDecimalInput(e.target.value);
                    setEditSubCredits(v === "" ? 0 : Number(v));
                  }}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label htmlFor="field-institutecoursessection-1876" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Weekly Theory Classes
                </label>
                <input id="field-institutecoursessection-1876"
                  type="text"
                  inputMode="decimal"
                  required
                  value={editSubTheory === 0 ? "" : String(editSubTheory)}
                  onChange={(e) => {
                    const v = sanitizeDecimalInput(e.target.value);
                    setEditSubTheory(v === "" ? 0 : Number(v));
                  }}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label htmlFor="field-institutecoursessection-1893" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Weekly Lab Classes
                </label>
                <input id="field-institutecoursessection-1893"
                  type="text"
                  inputMode="decimal"
                  required
                  value={editSubLab === 0 ? "" : String(editSubLab)}
                  onChange={(e) => {
                    const v = sanitizeDecimalInput(e.target.value);
                    setEditSubLab(v === "" ? 0 : Number(v));
                  }}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="field-institutecoursessection-1912" className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Topics (comma or newline separated)
              </label>
              <textarea id="field-institutecoursessection-1912"
                rows={4}
                value={editSubTopics}
                onChange={(e) => setEditSubTopics(e.target.value)}
                placeholder="Topic 1, Topic 2, Topic 3"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <p className="mt-1 text-xs text-slate-600">Separate topics with commas.</p>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingSubjectModal(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSubjectModal}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {savingSubjectModal ? "Saving..." : "Save Subject"}
              </button>
            </div>
          </form>
        )}
      </ActionModal>

      {/* View All Topics Modal */}
      <ActionModal
        open={viewingTopicsModal !== null}
        title={
          viewingTopicsModal
            ? `${viewingTopicsModal.subject.subjectCode ? `${viewingTopicsModal.subject.subjectCode} · ` : ""}${viewingTopicsModal.subject.subjectName}`
            : "Syllabus Topics"
        }
        subtitle={
          viewingTopicsModal
            ? `${viewingTopicsModal.course.title} · ${formatOrdinalYear(viewingTopicsModal.subject.yearNumber)} · ${viewingTopicsModal.course.termType === "TRIMESTER" ? "Trimester" : "Semester"} ${viewingTopicsModal.subject.termNumber} · ${viewingTopicsModal.subject.credits} Credits`
            : ""
        }
        maxWidthClass="max-w-lg"
        onClose={() => setViewingTopicsModal(null)}
      >
        {viewingTopicsModal && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {viewingTopicsModal.subject.weeklyTheoryCount}
                </strong>{" "}
                Theory / wk
              </span>
              <span>·</span>
              <span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {viewingTopicsModal.subject.weeklyLabCount}
                </strong>{" "}
                Labs / wk
              </span>
              <span>·</span>
              <span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {viewingTopicsModal.subject.topics?.length ?? 0}
                </strong>{" "}
                Total Topics
              </span>
            </div>

            {Array.isArray(viewingTopicsModal.subject.topics) &&
            viewingTopicsModal.subject.topics.length > 0 ? (
              <ol className="max-h-80 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                {viewingTopicsModal.subject.topics.map((topic, idx) => (
                  <li
                    key={`${topic}-${idx}`}
                    className="flex items-start gap-2.5 rounded-lg bg-white px-3 py-2 text-xs text-slate-800 shadow-2xs dark:bg-slate-900 dark:text-slate-200"
                  >
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 font-mono text-xs font-bold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{topic}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                No syllabus topics recorded for this subject.
              </p>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              {canManageCourses && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingTopicsModal;
                    setViewingTopicsModal(null);
                    openConfigureSubjectModal(target.subject, target.course);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Configure Subject
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingTopicsModal(null)}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </ActionModal>
    </div>
  );
}
