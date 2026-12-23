"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  normalizeCustomSections,
  type InstituteCustomSection,
} from "@/lib/institute-sections";
import { InstituteSectionContent } from "./InstituteSectionRenderer";
import { formatScholarshipAmount } from "@/lib/scholarship-utils";

interface InstituteDetail {
  id: number;
  instituteCode: string;
  shortTag: string;
  name: string;
  photoUrl?: string | null;
  description?: string | null;
  customSections?: InstituteCustomSection[];
  website?: string | null;
  registrarPhone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pincode?: string | null;
}

interface CourseDetail {
  id: number;
  courseId: string;
  courseCode: string;
  title: string;
  masterCourseId?: number | null;
  hasSpecialization: boolean;
  specializationName?: string | null;
  startYear: number;
  durationYears: number;
  termType: "SEMESTER" | "TRIMESTER";
  feeAmount?: number | null;
  feeCurrency?: string | null;
  departmentName?: string | null;
}

interface SubjectDetail {
  id: number;
  courseId: number;
  yearNumber: number;
  termNumber: number;
  subjectCode?: string | null;
  subjectName: string;
  credits: number;
  weeklyTheoryCount: number;
  weeklyLabCount: number;
  topics?: string[];
}

interface ScholarshipDetail {
  id: number;
  title: string;
  description?: string | null;
  sponsor?: string | null;
  amountType?: string | null;
  percentage: number;
  flatAmount?: number | null;
  flatCurrency?: string | null;
  eligibleMasterCourseIds?: number[];
}

export function StudentInstituteDetailView({
  instituteId,
}: {
  instituteId: string;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [institute, setInstitute] = useState<InstituteDetail | null>(null);
  const [courses, setCourses] = useState<CourseDetail[]>([]);
  const [subjects, setSubjects] = useState<SubjectDetail[]>([]);
  const [scholarships, setScholarships] = useState<ScholarshipDetail[]>([]);
  const [expandedScholarshipIds, setExpandedScholarshipIds] = useState<
    number[]
  >([]);
  const [expandedCourseIds, setExpandedCourseIds] = useState<number[]>([]);
  const [expandedYearKeys, setExpandedYearKeys] = useState<string[]>([]);
  const [expandedTermKeys, setExpandedTermKeys] = useState<string[]>([]);
  const [expandedTopicSubjectIds, setExpandedTopicSubjectIds] = useState<
    number[]
  >([]);
  const [reloadTick, setReloadTick] = useState(0);

  function toggleStringKey(
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    key: string,
  ) {
    setter((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  }

  function toggleNumberKey(
    setter: React.Dispatch<React.SetStateAction<number[]>>,
    key: number,
  ) {
    setter((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  }

  useEffect(() => {
    let active = true;

    async function loadDetail() {
      setLoading(true);
      setError(null);

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const res = await fetch(
            `/api/student/institutes/${encodeURIComponent(instituteId)}`,
            { cache: "no-store" },
          );
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            institute?: InstituteDetail;
            courses?: CourseDetail[];
            subjects?: SubjectDetail[];
            scholarships?: ScholarshipDetail[];
          };

          if (res.status >= 500 && attempt < 3) {
            await new Promise((r) => setTimeout(r, 350 * attempt));
            if (!active) return;
            continue;
          }

          if (!active) return;
          if (!res.ok || !data.institute) {
            setError(
              data.error ||
                (res.status >= 500
                  ? "Unable to load institute details right now. Please try again."
                  : "Institute not found."),
            );
            setLoading(false);
            return;
          }

          setInstitute(data.institute);
          setCourses(data.courses || []);
          setSubjects(data.subjects || []);
          setScholarships(data.scholarships || []);
          setLoading(false);
          return;
        } catch {
          if (attempt < 3) {
            await new Promise((r) => setTimeout(r, 350 * attempt));
            if (!active) return;
            continue;
          }
          if (active) {
            setError("Network error while loading institute page.");
            setLoading(false);
          }
        }
      }
    }

    void loadDetail();
    return () => {
      active = false;
    };
  }, [instituteId, reloadTick]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-6 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0b1629]">
          Loading institute details...
        </div>
      </div>
    );
  }

  if (error || !institute) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 px-6 py-10">
        <Link
          href="/student"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
        >
          ← Back to Student Portal
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-semibold text-red-700">
          <span>{error || "Institute not found."}</span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="shrink-0 rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const locationStr = [
    institute.city,
    institute.state,
    institute.country,
  ]
    .filter(Boolean)
    .join(", ");
  const customSections = normalizeCustomSections(institute.customSections);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-3.5 py-5 sm:px-6 sm:py-8">
      <div>
        <Link
          href="/student"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          ← Back to Student Portal
        </Link>
      </div>

      {/* Hero / Preview Info Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#0b1629]">
        <div className="grid gap-0 md:grid-cols-[320px_1fr]">
          <div className="aspect-[16/10] w-full bg-slate-100 md:aspect-auto md:min-h-[240px] dark:bg-slate-900">
            {institute.photoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={institute.photoUrl}
                alt={institute.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-mono text-lg font-bold text-slate-400">
                {institute.instituteCode}
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-blue-800 border border-blue-200">
                  {institute.instituteCode}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800 border border-emerald-200">
                  Validated Partner
                </span>
              </div>

              <h1 className="font-display mt-3 text-2xl font-semibold text-[#0B1F3A] sm:text-3xl dark:text-slate-100">
                {institute.name}
              </h1>

              {locationStr && (
                <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
                  {locationStr}
                  {institute.pincode ? ` · ${institute.pincode}` : ""}
                </p>
              )}

              <p className="mt-4 text-sm leading-relaxed text-slate-700 whitespace-pre-line dark:text-slate-300">
                {institute.description ||
                  "No detailed description has been added by this institute yet."}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              {institute.address && (
                <span>
                  <strong className="text-[#0B1F3A] dark:text-slate-200">
                    Address:
                  </strong>{" "}
                  {institute.address}
                </span>
              )}
              {institute.registrarPhone && (
                <span>
                  <strong className="text-[#0B1F3A] dark:text-slate-200">
                    Registrar:
                  </strong>{" "}
                  {institute.registrarPhone}
                </span>
              )}
              {institute.website && (
                <span>
                  <strong className="text-[#0B1F3A] dark:text-slate-200">
                    Website:
                  </strong>{" "}
                  <a
                    href={
                      institute.website.startsWith("http")
                        ? institute.website
                        : `https://${institute.website}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="break-all font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {institute.website}
                  </a>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Eligible Scholarships — top section beneath General Information */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 shadow-2xs dark:border-amber-900/50 dark:bg-amber-950/20">
        <h2 className="font-display text-lg font-semibold text-[#0B1F3A] dark:text-amber-200">
          Eligible Scholarships ({scholarships.length})
        </h2>
        {scholarships.length === 0 ? (
          <p className="mt-2 text-xs text-slate-600 dark:text-amber-100/70">
            No scholarships are currently listed for this institute.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {scholarships.map((s) => {
              const isOpen = expandedScholarshipIds.includes(s.id);
              return (
                <div
                  key={s.id}
                  className="rounded-xl border border-amber-300 bg-white px-4 py-3 text-xs shadow-2xs dark:border-amber-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                      {s.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                      {formatScholarshipAmount(s)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      toggleNumberKey(setExpandedScholarshipIds, s.id)
                    }
                    className="mt-2 text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {isOpen ? "Hide details" : "Read more"}
                  </button>

                  {isOpen && (
                    <dl className="mt-2.5 space-y-1.5 border-t border-amber-100 pt-2.5 text-[11px] dark:border-slate-800">
                      <div className="flex justify-between gap-3">
                        <dt className="font-medium text-slate-500 dark:text-slate-400">
                          Sponsor
                        </dt>
                        <dd className="text-right font-semibold text-slate-800 dark:text-slate-200">
                          {s.sponsor?.trim() || "A2A / Partner Institute"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="font-medium text-slate-500 dark:text-slate-400">
                          Amount
                        </dt>
                        <dd className="text-right font-semibold text-amber-900 dark:text-amber-200">
                          {formatScholarshipAmount(s)}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-medium text-slate-500 dark:text-slate-400">
                          Description
                        </dt>
                        <dd className="mt-0.5 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">
                          {s.description?.trim() ||
                            "No additional description provided for this scholarship."}
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Institute Sections — natural webpage content */}
      {customSections.length > 0 && (
        <div className="space-y-10 py-2">
          {customSections.map((sec) => (
            <section
              key={sec.id}
              className="space-y-3 border-t border-slate-200/80 pt-8 first:border-t-0 first:pt-0 dark:border-slate-800"
            >
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#0B1F3A] dark:text-slate-100">
                {sec.title}
              </h2>
              <InstituteSectionContent
                section={sec}
                courses={courses}
                scholarships={scholarships}
              />
            </section>
          ))}
        </div>
      )}

      {/* Courses Offered — 3-level cascading: Course -> Year -> Sem/Tri */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-[#0b1629]">
        <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="font-display text-xl font-semibold text-[#0B1F3A] dark:text-slate-100">
            Courses Offered ({courses.length})
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Expand a course, then a year, then a semester/trimester to explore
            subjects and topics.
          </p>
        </div>

        {courses.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No active courses listed for this institute yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {courses.map((course) => {
              const courseSubjectsList = subjects.filter(
                (s) => s.courseId === course.id,
              );
              const isCourseOpen = expandedCourseIds.includes(course.id);
              const termWord =
                course.termType === "TRIMESTER" ? "Trimester" : "Semester";
              const termShort =
                course.termType === "TRIMESTER" ? "tri" : "sem";
              const termsPerYear = course.termType === "TRIMESTER" ? 3 : 2;
              const totalYears = Math.max(
                course.durationYears || 1,
                ...courseSubjectsList.map((s) => s.yearNumber),
                1,
              );
              const years = Array.from({ length: totalYears }, (_, i) => i + 1);

              return (
                <div
                  key={course.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/50"
                >
                  <button
                    type="button"
                    onClick={() =>
                      toggleNumberKey(setExpandedCourseIds, course.id)
                    }
                    aria-expanded={isCourseOpen}
                    className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/60"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                          {course.title}
                        </h3>
                        <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {course.courseId}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {course.departmentName
                          ? `${course.departmentName} · `
                          : ""}
                        Starts {course.startYear} · {course.durationYears}{" "}
                        {course.durationYears === 1 ? "Year" : "Years"} (
                        {termWord} system)
                        {course.hasSpecialization && course.specializationName
                          ? ` · Specialization: ${course.specializationName}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {course.feeAmount !== null &&
                        course.feeAmount !== undefined
                          ? `${course.feeCurrency || "USD"} ${Number(course.feeAmount).toLocaleString()} / ${termShort}`
                          : "Fee not listed"}
                      </span>

                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        Subjects ({courseSubjectsList.length})
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className={`h-3.5 w-3.5 transition-transform duration-200 ${
                            isCourseOpen ? "rotate-180" : ""
                          }`}
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </span>
                    </div>
                  </button>

                  {isCourseOpen && (
                    <div className="space-y-2.5 border-t border-slate-200 bg-white/70 p-4 dark:border-slate-700 dark:bg-slate-950/30">
                      {years.map((year) => {
                        const yearKey = `${course.id}-y${year}`;
                        const yearSubjects = courseSubjectsList.filter(
                          (s) => s.yearNumber === year,
                        );
                        const isYearOpen = expandedYearKeys.includes(yearKey);
                        const maxTerm = Math.max(
                          termsPerYear,
                          ...yearSubjects.map((s) => s.termNumber),
                        );
                        const terms = Array.from(
                          { length: maxTerm },
                          (_, i) => i + 1,
                        );

                        return (
                          <div
                            key={yearKey}
                            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                toggleStringKey(setExpandedYearKeys, yearKey)
                              }
                              aria-expanded={isYearOpen}
                              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                                  Year {year}
                                </span>
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {yearSubjects.length} subject
                                  {yearSubjects.length === 1 ? "" : "s"}
                                </span>
                              </div>
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${
                                  isYearOpen ? "rotate-180" : ""
                                }`}
                              >
                                <polyline points="6 9 12 15 18 9" />
                              </svg>
                            </button>

                            {isYearOpen && (
                              <div className="space-y-2 border-t border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                                {terms.map((term) => {
                                  const termKey = `${course.id}-y${year}-t${term}`;
                                  const termSubjects = yearSubjects.filter(
                                    (s) => s.termNumber === term,
                                  );
                                  const isTermOpen =
                                    expandedTermKeys.includes(termKey);

                                  return (
                                    <div
                                      key={termKey}
                                      className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          toggleStringKey(
                                            setExpandedTermKeys,
                                            termKey,
                                          )
                                        }
                                        aria-expanded={isTermOpen}
                                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
                                      >
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs font-semibold text-blue-900 dark:text-blue-300">
                                            {termWord} {term}
                                          </span>
                                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800 dark:bg-blue-950/50 dark:text-blue-300">
                                            {termSubjects.length} subject
                                            {termSubjects.length === 1
                                              ? ""
                                              : "s"}
                                          </span>
                                        </div>
                                        <svg
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="2"
                                          className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200 ${
                                            isTermOpen ? "rotate-180" : ""
                                          }`}
                                        >
                                          <polyline points="6 9 12 15 18 9" />
                                        </svg>
                                      </button>

                                      {isTermOpen && (
                                        <div className="border-t border-slate-100 p-3 dark:border-slate-800">
                                          {termSubjects.length === 0 ? (
                                            <p className="text-xs text-slate-500">
                                              No subjects added for {termWord}{" "}
                                              {term} yet.
                                            </p>
                                          ) : (
                                            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                              {termSubjects.map((sub) => {
                                                const topics = Array.isArray(
                                                  sub.topics,
                                                )
                                                  ? sub.topics.filter(Boolean)
                                                  : [];
                                                const hasMoreTopics =
                                                  topics.length > 4;
                                                const showAllTopics =
                                                  expandedTopicSubjectIds.includes(
                                                    sub.id,
                                                  );
                                                const visibleTopics =
                                                  showAllTopics
                                                    ? topics
                                                    : topics.slice(0, 4);

                                                return (
                                                  <div
                                                    key={sub.id}
                                                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-700 dark:bg-slate-950/60"
                                                  >
                                                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                                                      <p className="font-bold text-[#0B1F3A] dark:text-slate-100">
                                                        {sub.subjectName}
                                                      </p>
                                                      {sub.subjectCode && (
                                                        <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                          {sub.subjectCode}
                                                        </span>
                                                      )}
                                                    </div>

                                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-900 dark:bg-blue-950 dark:text-blue-300">
                                                        {sub.credits} Credits
                                                      </span>
                                                      <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                                        {sub.weeklyTheoryCount}{" "}
                                                        Theory / wk ·{" "}
                                                        {sub.weeklyLabCount}{" "}
                                                        Labs / wk
                                                      </span>
                                                    </div>

                                                    {topics.length > 0 && (
                                                      <div className="mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                                                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                                                          Topics:
                                                        </span>{" "}
                                                        {visibleTopics.join(
                                                          ", ",
                                                        )}
                                                        {hasMoreTopics &&
                                                          !showAllTopics &&
                                                          "..."}
                                                        {hasMoreTopics && (
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              toggleNumberKey(
                                                                setExpandedTopicSubjectIds,
                                                                sub.id,
                                                              )
                                                            }
                                                            className="ml-1.5 font-semibold text-blue-700 hover:underline dark:text-blue-400"
                                                          >
                                                            {showAllTopics
                                                              ? "Show less"
                                                              : `View all ${topics.length} topics`}
                                                          </button>
                                                        )}
                                                      </div>
                                                    )}
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
