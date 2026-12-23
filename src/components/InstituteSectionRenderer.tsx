"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  EXPENSE_CURRENCIES,
  FALLBACK_USD_RATES,
  convertCurrency,
} from "@/lib/currency-rates";
import {
  getParagraphBlocks,
  type ExpenseTableBlockData,
  type InstituteCustomSection,
  type TextFormattingStyle,
} from "@/lib/institute-sections";
import {
  calculateAnnualTuition,
  calculateScholarshipConcession,
  formatCurrencyAmount,
  formatScholarshipAmount,
  normalizeAmountType,
} from "@/lib/scholarship-utils";

export interface ExpenseCourseOption {
  id: number;
  courseId?: string;
  title: string;
  masterCourseId?: number | null;
  termType?: string;
  feeAmount?: number | null;
  feeCurrency?: string | null;
}

export interface ExpenseScholarshipOption {
  id: number;
  title: string;
  description?: string | null;
  sponsor?: string | null;
  amountType?: string | null;
  percentage?: number | null;
  flatAmount?: number | null;
  flatCurrency?: string | null;
  eligibleMasterCourseIds?: number[];
}

function getFontSizeClass(size?: TextFormattingStyle["fontSize"]): string {
  switch (size) {
    case "base":
      return "text-base";
    case "lg":
      return "text-lg";
    case "xl":
      return "text-xl";
    default:
      return "text-sm";
  }
}

function getBlockStyleClasses(style?: TextFormattingStyle): string {
  return [
    getFontSizeClass(style?.fontSize),
    style?.bold ? "font-bold" : "",
    style?.italic ? "italic" : "",
    style?.underline ? "underline underline-offset-2" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Safely renders inline **bold**, __underline__, and *italic* markup
 * using React nodes (no dangerouslySetInnerHTML).
 */
export function renderFormattedText(text: string): ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("__") && part.endsWith("__") && part.length > 4) {
      return (
        <span key={idx} className="underline underline-offset-2">
          {part.slice(2, -2)}
        </span>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

function DynamicExpenseTable({
  expenseTable,
  courses,
  scholarships,
  introText,
}: {
  expenseTable: ExpenseTableBlockData;
  courses: ExpenseCourseOption[];
  scholarships: ExpenseScholarshipOption[];
  introText?: string;
}) {
  const [selectedCourseId, setSelectedCourseId] = useState<number>(
    courses[0]?.id ?? 0,
  );
  const [selectedScholarshipId, setSelectedScholarshipId] = useState<number>(0);
  const [displayCurrency, setDisplayCurrency] = useState<string>(
    (courses[0]?.feeCurrency || expenseTable.currency || "USD").toUpperCase(),
  );
  const [fxRates, setFxRates] =
    useState<Record<string, number>>(FALLBACK_USD_RATES);
  const [fxSource, setFxSource] = useState<"live" | "fallback">("fallback");

  useEffect(() => {
    let active = true;
    fetch("/api/currency/rates")
      .then((res) => res.json())
      .then(
        (data: {
          rates?: Record<string, number>;
          source?: "live" | "fallback";
        }) => {
          if (!active || !data?.rates) return;
          setFxRates(data.rates);
          setFxSource(data.source === "live" ? "live" : "fallback");
        },
      )
      .catch(() => {
        // Keep fallback rates
      });
    return () => {
      active = false;
    };
  }, []);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? courses[0] ?? null,
    [courses, selectedCourseId],
  );

  const validScholarships = useMemo(() => {
    if (!activeCourse) return scholarships;
    return scholarships.filter((sch) => {
      const eligibleIds = Array.isArray(sch.eligibleMasterCourseIds)
        ? sch.eligibleMasterCourseIds
        : [];
      if (eligibleIds.length === 0) return true;
      if (!activeCourse.masterCourseId) return false;
      return eligibleIds.includes(activeCourse.masterCourseId);
    });
  }, [activeCourse, scholarships]);

  const activeScholarship = useMemo(
    () =>
      validScholarships.find((s) => s.id === selectedScholarshipId) ?? null,
    [validScholarships, selectedScholarshipId],
  );

  const courseCurrency = (
    activeCourse?.feeCurrency ||
    expenseTable.currency ||
    "USD"
  ).toUpperCase();
  const expenseCurrency = (expenseTable.currency || courseCurrency).toUpperCase();
  const targetCurrency = (displayCurrency || courseCurrency).toUpperCase();

  const tuitionInfo = calculateAnnualTuition(
    activeCourse?.feeAmount,
    activeCourse?.termType,
  );
  const convertedPerTermFee = tuitionInfo.hasFee
    ? convertCurrency(
        Number(activeCourse?.feeAmount ?? 0),
        courseCurrency,
        targetCurrency,
        fxRates,
      )
    : 0;
  const convertedAnnualTuition = tuitionInfo.hasFee
    ? convertCurrency(
        tuitionInfo.annualTuition,
        courseCurrency,
        targetCurrency,
        fxRates,
      )
    : 0;

  const convertedScholarship = activeScholarship
    ? normalizeAmountType(activeScholarship.amountType) === "FLAT"
      ? {
          ...activeScholarship,
          flatAmount: convertCurrency(
            Number(activeScholarship.flatAmount ?? 0),
            activeScholarship.flatCurrency || courseCurrency,
            targetCurrency,
            fxRates,
          ),
          flatCurrency: targetCurrency,
        }
      : activeScholarship
    : null;

  const concessionInfo = calculateScholarshipConcession(
    convertedAnnualTuition,
    convertedScholarship,
  );

  const convertedRows = expenseTable.rows.map((row) => ({
    ...row,
    convertedAmount: convertCurrency(
      Number.isFinite(Number(row.amount)) ? Number(row.amount) : 0,
      expenseCurrency,
      targetCurrency,
      fxRates,
    ),
  }));

  const extraExpensesTotal = convertedRows.reduce(
    (sum, row) => sum + row.convertedAmount,
    0,
  );
  const preTotal = convertedAnnualTuition + extraExpensesTotal;
  const postTotal = concessionInfo.postTuition + extraExpensesTotal;
  const totalSavings = Math.max(0, preTotal - postTotal);
  const convertedSources = new Set<string>();
  if (tuitionInfo.hasFee && courseCurrency !== targetCurrency) {
    convertedSources.add(courseCurrency);
  }
  if (expenseTable.rows.length > 0 && expenseCurrency !== targetCurrency) {
    convertedSources.add(expenseCurrency);
  }
  if (
    activeScholarship &&
    normalizeAmountType(activeScholarship.amountType) === "FLAT"
  ) {
    const schCurrency = (
      activeScholarship.flatCurrency || courseCurrency
    ).toUpperCase();
    if (schCurrency !== targetCurrency) {
      convertedSources.add(schCurrency);
    }
  }
  const conversionRateLabels = Array.from(convertedSources).map((src) => {
    const rate = convertCurrency(1, src, targetCurrency, fxRates);
    const formattedRate = rate >= 1 ? rate.toFixed(2) : rate.toFixed(4);
    return `1 ${src} = ${formattedRate} ${targetCurrency}`;
  });
  const hasConversion = conversionRateLabels.length > 0;

  const formattedUpdatedAt = expenseTable.updatedAt
    ? (() => {
        const dt = new Date(expenseTable.updatedAt);
        return Number.isNaN(dt.getTime())
          ? expenseTable.updatedAt
          : dt.toLocaleString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });
      })()
    : null;

  return (
    <div className="space-y-4">
      {introText?.trim() && (
        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {renderFormattedText(introText)}
        </p>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-700 dark:bg-[#0b1629]">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div>
            <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
              Annual Cost Calculator (1 Academic Year)
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              All costs listed below are considered for <strong>1 full year</strong>.
              Tuition is automatically calculated from the selected course&apos;s per-
              {tuitionInfo.termLabel} fee ({tuitionInfo.termsPerYear}{" "}
              {tuitionInfo.termLabel}s/year).
            </p>
          </div>
          {formattedUpdatedAt && (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Last updated: {formattedUpdatedAt}
            </span>
          )}
        </div>

        {/* Dynamic Selectors */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Select Course
            </label>
            <select
              value={activeCourse?.id ?? 0}
              onChange={(e) => {
                setSelectedCourseId(Number(e.target.value));
                setSelectedScholarshipId(0);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {courses.length === 0 ? (
                <option value={0}>No active courses available</option>
              ) : (
                courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                    {course.courseId ? ` (${course.courseId})` : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Select Eligible Scholarship
            </label>
            <select
              value={activeScholarship?.id ?? 0}
              onChange={(e) => setSelectedScholarshipId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value={0}>No Scholarship (Standard Fee)</option>
              {validScholarships.map((sch) => (
                <option key={sch.id} value={sch.id}>
                  {sch.title} ({formatScholarshipAmount(sch)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Convert Currency
            </label>
            <select
              value={targetCurrency}
              onChange={(e) => setDisplayCurrency(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {Array.from(
                new Set([
                  courseCurrency,
                  expenseCurrency,
                  ...EXPENSE_CURRENCIES,
                ]),
              ).map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Cost Breakdown Table */}
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-[#0B1F3A] dark:bg-slate-800 dark:text-slate-100">
                <th className="border-b border-r border-slate-200 px-3.5 py-2.5 font-bold dark:border-slate-700">
                  Expense Item (Per Year)
                </th>
                <th className="border-b border-r border-slate-200 px-3.5 py-2.5 text-right font-bold dark:border-slate-700">
                  Pre-Concession
                </th>
                <th className="border-b border-slate-200 px-3.5 py-2.5 text-right font-bold dark:border-slate-700">
                  Post-Concession
                </th>
              </tr>
            </thead>
            <tbody>
              {/* Annual Course Tuition Row */}
              <tr className="bg-blue-50/40 dark:bg-blue-950/20">
                <td className="border-b border-r border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
                  <p className="font-bold text-[#0B1F3A] dark:text-slate-100">
                    Annual Tuition Fee
                    {activeCourse ? ` — ${activeCourse.title}` : ""}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tuitionInfo.hasFee
                      ? `${formatCurrencyAmount(convertedPerTermFee, targetCurrency)} / ${tuitionInfo.termLabel} × ${tuitionInfo.termsPerYear} ${tuitionInfo.termLabel}s${courseCurrency !== targetCurrency ? ` (from ${formatCurrencyAmount(Number(activeCourse?.feeAmount ?? 0), courseCurrency)})` : ""}`
                      : "Course fee not configured by institute"}
                  </p>
                </td>
                <td className="border-b border-r border-slate-200 px-3.5 py-2.5 text-right font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-200">
                  {tuitionInfo.hasFee
                    ? formatCurrencyAmount(convertedAnnualTuition, targetCurrency)
                    : "—"}
                </td>
                <td className="border-b border-slate-200 px-3.5 py-2.5 text-right font-bold text-emerald-700 dark:border-slate-700 dark:text-emerald-300">
                  {tuitionInfo.hasFee
                    ? formatCurrencyAmount(concessionInfo.postTuition, targetCurrency)
                    : "—"}
                </td>
              </tr>

              {/* Institute-configured annual expense rows */}
              {convertedRows.map((row) => (
                <tr
                  key={row.id}
                  className="odd:bg-white even:bg-slate-50/60 dark:odd:bg-slate-900 dark:even:bg-slate-900/50"
                >
                  <td className="border-b border-r border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {row.label || "Annual Expense"}
                    </p>
                    {row.notes?.trim() && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {row.notes}
                      </p>
                    )}
                  </td>
                  <td className="border-b border-r border-slate-200 px-3.5 py-2.5 text-right text-slate-700 dark:border-slate-700 dark:text-slate-300">
                    {formatCurrencyAmount(row.convertedAmount, targetCurrency)}
                  </td>
                  <td className="border-b border-slate-200 px-3.5 py-2.5 text-right text-slate-700 dark:border-slate-700 dark:text-slate-300">
                    {formatCurrencyAmount(row.convertedAmount, targetCurrency)}
                  </td>
                </tr>
              ))}

              {/* Scholarship Concession Row */}
              {activeScholarship && (
                <tr className="bg-amber-50/70 dark:bg-amber-950/25">
                  <td className="border-b border-r border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                      Scholarship Applied: {activeScholarship.title}
                    </p>
                    <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                      {formatScholarshipAmount(activeScholarship)}
                      {activeScholarship.sponsor
                        ? ` · Sponsor: ${activeScholarship.sponsor}`
                        : ""}
                    </p>
                    {concessionInfo.cappedExcess > 0 &&
                      normalizeAmountType(activeScholarship.amountType) ===
                        "FLAT" && (
                        <p className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                          Scholarship exceeds annual tuition by{" "}
                          {formatCurrencyAmount(
                            concessionInfo.cappedExcess,
                            targetCurrency,
                          )}
                          . The excess amount is removed and not applied to your
                          balance or other expenses.
                        </p>
                      )}
                  </td>
                  <td className="border-b border-r border-slate-200 px-3.5 py-2.5 text-right text-slate-400 dark:border-slate-700">
                    —
                  </td>
                  <td className="border-b border-slate-200 px-3.5 py-2.5 text-right font-bold text-amber-900 dark:border-slate-700 dark:text-amber-200">
                    −{" "}
                    {formatCurrencyAmount(
                      concessionInfo.concession,
                      targetCurrency,
                    )}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[#0B1F3A] text-white dark:bg-slate-800">
                <td className="px-3.5 py-3 font-bold">
                  Final Estimated Annual Cost (1 Year)
                  {totalSavings > 0 && (
                    <span className="ml-2 inline-block rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                      Saves {formatCurrencyAmount(totalSavings, targetCurrency)}/yr
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-3 text-right font-semibold">
                  {formatCurrencyAmount(preTotal, targetCurrency)}
                </td>
                <td className="px-3.5 py-3 text-right text-sm font-bold text-emerald-300">
                  {formatCurrencyAmount(postTotal, targetCurrency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {expenseTable.note?.trim() && (
          <p className="mt-3 text-[11px] italic text-slate-500 dark:text-slate-400">
            {expenseTable.note}
          </p>
        )}
        {hasConversion && (
          <p className="mt-2 text-[11px] font-medium text-blue-700 dark:text-blue-300">
            Converted to {targetCurrency} using{" "}
            {fxSource === "live"
              ? "live exchange rates"
              : "reference exchange rates"}{" "}
            ({conversionRateLabels.join(" · ")}). Actual bank/tuition conversion
            rates may vary slightly.
          </p>
        )}
      </div>
    </div>
  );
}

export function InstituteSectionContent({
  section,
  courses = [],
  scholarships = [],
}: {
  section: InstituteCustomSection;
  courses?: ExpenseCourseOption[];
  scholarships?: ExpenseScholarshipOption[];
}) {
  const type = section.type ?? "PARAGRAPH";

  if (type === "EXPENSE_TABLE") {
    const expenseTable: ExpenseTableBlockData = section.expenseTable ?? {
      currency: "USD",
      rows: [],
      updatedAt: "",
      note: "",
    };
    return (
      <DynamicExpenseTable
        expenseTable={expenseTable}
        courses={courses}
        scholarships={scholarships}
        introText={section.content}
      />
    );
  }

  if (type === "TABLE") {
    const headers = section.table?.headers ?? [];
    const rows = section.table?.rows ?? [];
    const fullWidthSet = new Set(section.table?.fullWidthRows ?? []);
    if (headers.length === 0) {
      return (
        <p className="text-xs text-slate-500">No table columns configured.</p>
      );
    }

    return (
      <div className="space-y-3">
        {section.content?.trim() && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {renderFormattedText(section.content)}
          </p>
        )}
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-[#0B1F3A] dark:bg-slate-800 dark:text-slate-100">
                {headers.map((header, colIdx) => (
                  <th
                    key={colIdx}
                    className="border-b border-r border-slate-200 px-3.5 py-2.5 font-bold last:border-r-0 dark:border-slate-700"
                  >
                    {header || `Column ${colIdx + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={headers.length}
                    className="px-3.5 py-4 text-center text-slate-500"
                  >
                    No rows added yet.
                  </td>
                </tr>
              ) : (
                rows.map((row, rowIdx) =>
                  fullWidthSet.has(rowIdx) ? (
                    <tr key={rowIdx}>
                      <td
                        colSpan={headers.length}
                        className="border-b border-slate-200 bg-slate-100/80 px-3.5 py-2.5 font-semibold text-[#0B1F3A] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
                      >
                        {renderFormattedText(row[0] ?? "")}
                      </td>
                    </tr>
                  ) : (
                    <tr
                      key={rowIdx}
                      className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-900/50"
                    >
                      {headers.map((_, colIdx) => (
                        <td
                          key={colIdx}
                          className="border-b border-r border-slate-200 px-3.5 py-2.5 text-slate-700 last:border-r-0 dark:border-slate-700 dark:text-slate-300"
                        >
                          {row[colIdx] ?? ""}
                        </td>
                      ))}
                    </tr>
                  ),
                )
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (type === "IMAGES") {
    const items = section.images?.items ?? [];
    const columns = section.images?.columns ?? 2;
    const captionMode = section.images?.captionMode ?? "PER_IMAGE";
    const gridCaption = section.images?.gridCaption?.trim() ?? "";

    const gridColsClass =
      columns === 1
        ? "grid-cols-1"
        : columns === 3
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          : columns === 4
            ? "grid-cols-2 lg:grid-cols-4"
            : "grid-cols-1 sm:grid-cols-2";

    if (items.length === 0) {
      return (
        <p className="text-xs text-slate-500">
          No images added to this section yet.
        </p>
      );
    }

    const showPerImageCaption =
      captionMode === "PER_IMAGE" || captionMode === "BOTH";
    const showGridCaption =
      (captionMode === "PER_GRID" || captionMode === "BOTH") &&
      Boolean(gridCaption);

    return (
      <div className="space-y-3">
        {section.content?.trim() && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {renderFormattedText(section.content)}
          </p>
        )}
        <div className={`grid gap-3.5 ${gridColsClass}`}>
          {items.map((img) => (
            <figure
              key={img.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={img.caption || section.title || "Institute section image"}
                  className="h-full w-full object-cover"
                />
              </div>
              {showPerImageCaption && img.caption?.trim() && (
                <figcaption className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  {img.caption}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
        {showGridCaption && (
          <p className="text-center text-xs italic text-slate-500 dark:text-slate-400">
            {gridCaption}
          </p>
        )}
      </div>
    );
  }

  const blocks = getParagraphBlocks(section);

  return (
    <div className="space-y-3">
      {blocks.map((block) => {
        const styleClasses = getBlockStyleClasses(block.style);
        if (block.kind === "POINTS") {
          const points = block.items.map((p) => p.trim()).filter(Boolean);
          if (points.length === 0) return null;
          return (
            <ul
              key={block.id}
              className={`list-disc space-y-1.5 pl-5 leading-relaxed text-slate-600 dark:text-slate-300 ${styleClasses}`}
            >
              {points.map((point, idx) => (
                <li key={idx}>{renderFormattedText(point)}</li>
              ))}
            </ul>
          );
        }

        if (!block.text.trim()) return null;
        return (
          <p
            key={block.id}
            className={`whitespace-pre-line leading-relaxed text-slate-600 dark:text-slate-300 ${styleClasses}`}
          >
            {renderFormattedText(block.text)}
          </p>
        );
      })}
    </div>
  );
}
