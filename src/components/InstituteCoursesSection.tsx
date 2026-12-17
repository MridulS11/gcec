"use client";

import { useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import {
  DataListBody,
  DataListCell,
  DataListContainer,
  DataListEmpty,
  DataListHeader,
  DataListHeaderCell,
  DataListRow,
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
  durationYears: number;
  termType: "SEMESTER" | "TRIMESTER";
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
  const [courseParentDeptId, setCourseParentDeptId] = useState<number>(0);
  const [courseSubDeptId, setCourseSubDeptId] = useState<number>(0);
  const [selectedMasterCourseId, setSelectedMasterCourseId] =
    useState<number>(0);
  const [hasSpecialization, setHasSpecialization] = useState(false);
  const [specializationName, setSpecializationName] = useState("");
  const [durationYears, setDurationYears] = useState<number>(4);
  const [termType, setTermType] = useState<"SEMESTER" | "TRIMESTER">(
    "SEMESTER",
  );
  const [addingCourse, setAddingCourse] = useState(false);

  // Expanded Course Curriculum State
  const [expandedCourseId, setExpandedCourseId] = useState<number | null>(null);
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

  async function handleAddCourse(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    setSuccessMsg(null);
    if (!effectiveCourseDeptId) {
      onError("Please select a department or sub-department first.");
      return;
    }
    if (!effectiveMasterCourseId) {
      onError("Please select a course from the standardized catalog.");
      return;
    }
    if (hasSpecialization && specializationName.trim().length < 2) {
      onError("Please enter a specialization name.");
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
          durationYears,
          termType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to add course.";
        onError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setHasSpecialization(false);
      setSpecializationName("");
      const courseMsg = `Added course ${data.course?.courseId || ""}.`;
      setSuccessMsg(courseMsg);
      showSnackbar(courseMsg);
      await onReload();
    } finally {
      setAddingCourse(false);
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
      await onReload();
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
      await onReload();
    } finally {
      setAddingSubject(false);
    }
  }

  async function handleDeleteSubject(subjectId: number) {
    onError(null);
    setSuccessMsg(null);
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
    setSuccessMsg("Subject removed from curriculum.");
    showSnackbar("Subject removed from curriculum.");
    await onReload();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <h3 className="text-base font-bold text-[#0B1F3A]">
        Courses &amp; Curriculum
      </h3>
      <p className="mt-1 text-xs text-slate-500">
        Course IDs are automatically generated from your institute tag (
        <code>{instituteShortTag}-&lt;COURSE&gt;-26</code>). Configure duration,
        semester/trimester structure, and subjects for each course.
      </p>

      {successMsg && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          {successMsg}
        </p>
      )}

      {canManageCourses && (
        <form onSubmit={handleAddCourse} className="mt-4 space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Department
              </label>
              <select
                value={effectiveCourseParentId}
                onChange={(e) => {
                  setCourseParentDeptId(Number(e.target.value));
                  setCourseSubDeptId(0);
                }}
                disabled={courseParentOptions.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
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
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Sub-Department
              </label>
              <select
                value={effectiveCourseSubDeptValue}
                onChange={(e) => setCourseSubDeptId(Number(e.target.value))}
                disabled={availableCourseSubDepts.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-50 disabled:text-slate-400"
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

          <div className="grid gap-2.5 sm:grid-cols-4">
            <div className="sm:col-span-3">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Course (Standardized Catalog)
                </label>
                <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-800">
                  Course ID Preview: {instituteShortTag}-{previewCourseCode}-26
                </span>
              </div>
              <select
                value={effectiveMasterCourseId}
                onChange={(e) =>
                  setSelectedMasterCourseId(Number(e.target.value))
                }
                disabled={masterCourses.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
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

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Duration
                </label>
                <select
                  value={durationYears}
                  onChange={(e) => setDurationYears(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  {[1, 2, 3, 4, 5, 6].map((y) => (
                    <option key={y} value={y}>
                      {y} {y === 1 ? "Year" : "Years"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Term Type
                </label>
                <select
                  value={termType}
                  onChange={(e) =>
                    setTermType(e.target.value as "SEMESTER" | "TRIMESTER")
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="SEMESTER">Semester</option>
                  <option value="TRIMESTER">Trimester</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
              <input
                type="checkbox"
                checked={hasSpecialization}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setHasSpecialization(checked);
                  if (!checked) setSpecializationName("");
                }}
                className="accent-[#0B1F3A]"
              />
              <span>Add Specialization</span>
            </label>

            {hasSpecialization && (
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Specialization Name
                </label>
                <input
                  type="text"
                  required
                  value={specializationName}
                  onChange={(e) => setSpecializationName(e.target.value)}
                  placeholder="e.g. Artificial Intelligence, Data Science, Organic Chemistry"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={courseParentOptions.length === 0 || addingCourse}
            className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
          >
            {addingCourse ? "Adding Course..." : "Add Course"}
          </button>
        </form>
      )}

      <div className="mt-6">
        <DataListContainer minWidthClass="min-w-[780px]">
          <DataListHeader columnsClass="grid-cols-[minmax(200px,2fr)_minmax(160px,1.5fr)_140px_110px_165px]">
            <DataListHeaderCell label="Course" sortable />
            <DataListHeaderCell label="Department" sortable />
            <DataListHeaderCell label="Structure" sortable />
            <DataListHeaderCell label="Subjects" sortable />
            <DataListHeaderCell label="Actions" alignRight />
          </DataListHeader>

          {courses.length === 0 ? (
            <DataListEmpty message="No courses added yet." />
          ) : (
            <DataListBody>
              {courses.map((c) => {
                const dept =
                  allDepartments.find((d) => d.id === c.instituteDepartmentId) ??
                  departments.find((d) => d.id === c.instituteDepartmentId);
                const subjectsForCourse = courseSubjects.filter(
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

                return (
                  <DataListRow
                    key={c.id}
                    columnsClass="grid-cols-[minmax(200px,2fr)_minmax(160px,1.5fr)_140px_110px_165px]"
                    expandedContent={
                      isExpanded ? (
                        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                          {/* Duration & Term System Configuration */}
                          {canManageCourses && (
                            <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                              <div>
                                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  Course Duration
                                </label>
                                <select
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
                                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  Academic System
                                </label>
                                <select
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
                                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
                              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
                                    className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors ${
                                      activeYear === yr
                                        ? "bg-[#0B1F3A] text-white"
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
                              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
                                    className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors ${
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
                              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A] dark:text-slate-200">
                                Add Subject · {formatOrdinalYear(activeYear)} ·{" "}
                                {termLabel} {activeTerm}
                              </p>

                              <div className="grid gap-2.5 sm:grid-cols-3">
                                <div>
                                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                    Subject Code (Optional)
                                  </label>
                                  <input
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
                                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                    Subject Name
                                  </label>
                                  <input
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
                                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                    Credits
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={30}
                                    required
                                    value={credits}
                                    onChange={(e) =>
                                      setCredits(Number(e.target.value))
                                    }
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                    Weekly Theory Classes
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={40}
                                    required
                                    value={weeklyTheoryCount}
                                    onChange={(e) =>
                                      setWeeklyTheoryCount(
                                        Number(e.target.value),
                                      )
                                    }
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                    Weekly Labs Count
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={40}
                                    required
                                    value={weeklyLabCount}
                                    onChange={(e) =>
                                      setWeeklyLabCount(Number(e.target.value))
                                    }
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                  Topics (comma or newline separated)
                                </label>
                                <textarea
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
                                className="rounded-xl bg-[#0B1F3A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 dark:bg-blue-600"
                              >
                                {addingSubject
                                  ? "Adding Subject..."
                                  : "Add Subject"}
                              </button>
                            </form>
                          )}

                          {/* Subjects List for Selected Year & Term */}
                          <div>
                            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              Subjects in {formatOrdinalYear(activeYear)} ·{" "}
                              {termLabel} {activeTerm} (
                              {filteredSubjects.length})
                            </p>
                            <DataListContainer minWidthClass="min-w-[540px]">
                              <DataListHeader columnsClass="grid-cols-[minmax(180px,2fr)_140px_minmax(150px,1.5fr)_90px]">
                                <DataListHeaderCell label="Subject" sortable />
                                <DataListHeaderCell label="Schedule" sortable />
                                <DataListHeaderCell label="Topics" />
                                <DataListHeaderCell label="Action" alignRight />
                              </DataListHeader>

                              {filteredSubjects.length === 0 ? (
                                <DataListEmpty
                                  message={`No subjects added for ${formatOrdinalYear(activeYear)} · ${termLabel} ${activeTerm} yet.`}
                                />
                              ) : (
                                <DataListBody>
                                  {filteredSubjects.map((sub) => (
                                    <DataListRow
                                      key={sub.id}
                                      columnsClass="grid-cols-[minmax(180px,2fr)_140px_minmax(150px,1.5fr)_90px]"
                                    >
                                      <DataListCell
                                        primary={sub.subjectName}
                                        secondary={`${sub.subjectCode ? `${sub.subjectCode} · ` : ""}${sub.credits} Credits`}
                                      />
                                      <DataListCell
                                        primary={`${sub.weeklyTheoryCount} Theory / wk`}
                                        secondary={`${sub.weeklyLabCount} Labs / wk`}
                                      />
                                      <DataListCell
                                        primary={
                                          Array.isArray(sub.topics) &&
                                          sub.topics.length > 0
                                            ? `${sub.topics.length} topic${sub.topics.length === 1 ? "" : "s"}`
                                            : "No topics"
                                        }
                                        secondary={
                                          Array.isArray(sub.topics) &&
                                          sub.topics.length > 0
                                            ? sub.topics.slice(0, 3).join(", ")
                                            : undefined
                                        }
                                      />
                                      <div className="flex justify-end">
                                        {canManageCourses ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleDeleteSubject(sub.id)
                                            }
                                            className="rounded-xl border border-red-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400"
                                          >
                                            Remove
                                          </button>
                                        ) : (
                                          <span className="text-xs text-slate-400">
                                            —
                                          </span>
                                        )}
                                      </div>
                                    </DataListRow>
                                  ))}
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
                      primary={`${courseDuration} ${courseDuration === 1 ? "Yr" : "Yrs"}`}
                      secondary={termLabel}
                    />
                    <div>
                      <DataListStatusBadge
                        tone="info"
                        label={`${subjectsForCourse.length} subject${subjectsForCourse.length === 1 ? "" : "s"}`}
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => toggleCourseCurriculum(c)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300"
                      >
                        {isExpanded
                          ? "Close"
                          : canManageCourses
                            ? "Manage Subjects"
                            : "View Subjects"}
                      </button>
                    </div>
                  </DataListRow>
                );
              })}
            </DataListBody>
          )}
        </DataListContainer>
      </div>
    </div>
  );
}
