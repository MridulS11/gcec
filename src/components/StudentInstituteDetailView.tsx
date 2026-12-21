"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface InstituteCustomSection {
  id: string;
  title: string;
  content: string;
}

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
  percentage: number;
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
  const [expandedCourseId, setExpandedCourseId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/student/institutes/${encodeURIComponent(instituteId)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = await res.json();
        return { ok: res.ok, data };
      })
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok || !data.institute) {
          setError(data.error || "Institute not found.");
          return;
        }
        setInstitute(data.institute);
        setCourses(data.courses || []);
        setSubjects(data.subjects || []);
        setScholarships(data.scholarships || []);
      })
      .catch(() => {
        if (active) setError("Network error while loading institute page.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [instituteId]);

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
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-semibold text-red-700">
          {error || "Institute not found."}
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
  const customSections = Array.isArray(institute.customSections)
    ? institute.customSections
    : [];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-6 py-8">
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
                    className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {institute.website}
                  </a>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Custom Institute Sections */}
      {customSections.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          {customSections.map((sec) => (
            <div
              key={sec.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-[#0b1629]"
            >
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A] dark:text-slate-100">
                {sec.title}
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {sec.content}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Eligible Scholarships */}
      {scholarships.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 shadow-2xs dark:border-amber-900/50 dark:bg-amber-950/20">
          <h2 className="font-display text-lg font-semibold text-[#0B1F3A] dark:text-amber-200">
            Eligible Scholarships ({scholarships.length})
          </h2>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {scholarships.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs shadow-2xs dark:border-amber-800 dark:bg-slate-900"
              >
                <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                  {s.title}
                </span>
                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                  {s.percentage}% Coverage
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Courses Offered */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-[#0b1629]">
        <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="font-display text-xl font-semibold text-[#0B1F3A] dark:text-slate-100">
            Courses Offered ({courses.length})
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            View course duration, tuition fees per semester/trimester, and
            curriculum subjects.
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
              const isExpanded = expandedCourseId === course.id;
              const termWord =
                course.termType === "TRIMESTER" ? "Trimester" : "Semester";
              const termShort =
                course.termType === "TRIMESTER" ? "tri" : "sem";

              return (
                <div
                  key={course.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-900/50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                          {course.title}
                        </h3>
                        <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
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

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCourseId(isExpanded ? null : course.id)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {isExpanded
                          ? "Hide Subjects"
                          : `Subjects (${courseSubjectsList.length})`}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-700">
                      {courseSubjectsList.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No curriculum subjects published for this course yet.
                        </p>
                      ) : (
                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {courseSubjectsList.map((sub) => (
                            <div
                              key={sub.id}
                              className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              <p className="font-bold text-[#0B1F3A] dark:text-slate-100">
                                {sub.subjectName}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Year {sub.yearNumber} · {termWord}{" "}
                                {sub.termNumber} · {sub.credits} Credits
                              </p>
                              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                                {sub.weeklyTheoryCount} Theory ·{" "}
                                {sub.weeklyLabCount} Labs / wk
                              </p>
                              {Array.isArray(sub.topics) &&
                                sub.topics.length > 0 && (
                                  <p className="mt-1.5 text-[11px] text-slate-500">
                                    Topics: {sub.topics.slice(0, 4).join(", ")}
                                    {sub.topics.length > 4 ? "..." : ""}
                                  </p>
                                )}
                            </div>
                          ))}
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
    </div>
  );
}
