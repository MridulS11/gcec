"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { buildPaginationMeta, type PaginationMeta } from "@/lib/pagination";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { DataListPagination } from "./DataList";

interface ExplorableInstitute {
  id: number;
  instituteCode: string;
  name: string;
  photoUrl?: string | null;
  description?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  courseCount: number;
}

function formatLocation(inst: ExplorableInstitute): string {
  return (
    [inst.city, inst.state, inst.country].filter(Boolean).join(", ") ||
    "Location not specified"
  );
}

export function StudentExploreInstitutes() {
  const [viewMode, setViewMode] = useState<"GRID" | "LIST">("GRID");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const [courseFilter, setCourseFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);

  const [institutes, setInstitutes] = useState<ExplorableInstitute[]>([]);
  const [courseOptions, setCourseOptions] = useState<string[]>([]);
  const [locationOptions, setLocationOptions] = useState<string[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(() =>
    buildPaginationMeta(1, 9, 0),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInstitutes = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
    if (courseFilter) params.set("course", courseFilter);
    if (locationFilter) params.set("location", locationFilter);

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(`/api/student/institutes?${params.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          institutes?: ExplorableInstitute[];
          pagination?: PaginationMeta;
          filterOptions?: { courses?: string[]; locations?: string[] };
        };

        if (res.status >= 500 && attempt < 3) {
          await new Promise((r) => setTimeout(r, 350 * attempt));
          continue;
        }

        if (!res.ok) {
          setError(
            data.error ||
              (res.status >= 500
                ? "Unable to load institutes right now. Please try again."
                : "Unable to load institutes."),
          );
          setLoading(false);
          return;
        }

        setInstitutes(data.institutes || []);
        if (data.pagination) setPagination(data.pagination);
        if (data.filterOptions?.courses) {
          setCourseOptions(data.filterOptions.courses);
        }
        if (data.filterOptions?.locations) {
          setLocationOptions(data.filterOptions.locations);
        }
        setLoading(false);
        return;
      } catch {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 350 * attempt));
          continue;
        }
        setError("Network error while loading institutes.");
        setLoading(false);
      }
    }
  }, [page, pageSize, debouncedSearch, courseFilter, locationFilter]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadInstitutes();
    }, 0);
    return () => clearTimeout(id);
  }, [loadInstitutes]);

  const hasFilters =
    search.trim().length > 0 || courseFilter !== "" || locationFilter !== "";

  return (
    <div className="space-y-5">
      {/* Search, Course/Location Filters & View Switcher */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#0b1629]">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full min-w-0 sm:min-w-[200px] sm:flex-1">
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Search Institutes
            </label>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by institute name, code, city, or course..."
              className="w-full rounded-lg border border-blue-300/90 bg-blue-50/40 px-3 py-2 text-xs font-medium text-slate-900 shadow-2xs transition-colors placeholder:text-slate-500 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-500/45 dark:bg-blue-950/35 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-900"
            />
          </div>

          <div className="w-full sm:w-52">
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Filter by Course
            </label>
            <select
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">All Courses</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-48">
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Filter by Location
            </label>
            <select
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">All Locations</option>
              {locationOptions.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          {/* Grid / List View Toggle */}
          <div
            role="group"
            aria-label="Institute view mode"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => setViewMode("GRID")}
              aria-pressed={viewMode === "GRID"}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "GRID"
                  ? "bg-[#0B1F3A] text-white shadow-2xs dark:bg-blue-600"
                  : "text-slate-600 hover:text-[#0B1F3A] dark:text-slate-300"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5"
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode("LIST")}
              aria-pressed={viewMode === "LIST"}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "LIST"
                  ? "bg-[#0B1F3A] text-white shadow-2xs dark:bg-blue-600"
                  : "text-slate-600 hover:text-[#0B1F3A] dark:text-slate-300"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5"
              >
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <circle cx="4" cy="6" r="1" />
                <circle cx="4" cy="12" r="1" />
                <circle cx="4" cy="18" r="1" />
              </svg>
              List
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Showing {institutes.length} of {pagination.total} institute
            {pagination.total === 1 ? "" : "s"}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setCourseFilter("");
                setLocationFilter("");
                setPage(1);
              }}
              className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadInstitutes()}
            className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
          >
            Try Again
          </button>
        </div>
      )}

      {loading && institutes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0b1629]">
          Loading institutes...
        </div>
      ) : institutes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0b1629]">
          {hasFilters
            ? "No institutes match your selected course or location filters."
            : "No validated institutes are listed yet."}
        </div>
      ) : viewMode === "GRID" ? (
        /* GRID VIEW: Image, Name, Location, Read More ONLY — entire card clickable */
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {institutes.map((inst) => (
            <Link
              key={inst.id}
              href={`/student/institutes/${inst.id}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-[#0b1629] dark:hover:border-blue-700"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
                {inst.photoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={inst.photoUrl}
                    alt={inst.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-bold uppercase tracking-wider text-slate-400">
                    {inst.instituteCode}
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h4 className="font-display text-base font-semibold leading-snug text-[#0B1F3A] group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                    {inst.name}
                  </h4>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {formatLocation(inst)}
                  </p>
                </div>

                <span className="mt-4 inline-flex w-fit items-center gap-1 rounded-xl bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white transition-colors group-hover:bg-[#14325c] dark:bg-blue-600 dark:group-hover:bg-blue-500">
                  Read More →
                </span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        /* LIST VIEW: Image, Name, Location, Description, Read More — entire card clickable */
        <div className="space-y-3">
          {institutes.map((inst) => (
            <Link
              key={inst.id}
              href={`/student/institutes/${inst.id}`}
              className="group flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition-all hover:border-blue-300 hover:shadow-md sm:flex-row sm:items-center dark:border-slate-800 dark:bg-[#0b1629] dark:hover:border-blue-700"
            >
              <div className="h-32 w-full shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-28 sm:w-44 dark:bg-slate-900">
                {inst.photoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={inst.photoUrl}
                    alt={inst.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-bold uppercase tracking-wider text-slate-400">
                    {inst.instituteCode}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-lg font-semibold leading-snug text-[#0B1F3A] group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                      {inst.name}
                    </h4>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {formatLocation(inst)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white transition-colors group-hover:bg-[#14325c] dark:bg-blue-600 dark:group-hover:bg-blue-500">
                    Read More →
                  </span>
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {inst.description ||
                    "No description provided yet. Click to view institute details and available courses."}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <DataListPagination
        pagination={pagination}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        loading={loading}
      />
    </div>
  );
}
