export type ScholarshipAmountType = "PERCENTAGE" | "FLAT";

export interface ScholarshipAmountFields {
  amountType?: string | null;
  percentage?: number | null;
  flatAmount?: number | null;
  flatCurrency?: string | null;
}

export function normalizeAmountType(raw?: string | null): ScholarshipAmountType {
  return raw === "FLAT" ? "FLAT" : "PERCENTAGE";
}

export function formatCurrencyAmount(
  amount: number,
  currency?: string | null,
): string {
  const code = (currency || "USD").toUpperCase();
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${code} ${safe.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

/** Formats a scholarship value as either `<currency> <amount> Flat` or `<pct>% per sem/tri`. */
export function formatScholarshipAmount(
  s: ScholarshipAmountFields,
  opts?: { compact?: boolean },
): string {
  const type = normalizeAmountType(s.amountType);
  if (type === "FLAT") {
    const amount = Number(s.flatAmount ?? 0);
    return `${formatCurrencyAmount(amount, s.flatCurrency)} Flat`;
  }
  const pct = Number(s.percentage ?? 0);
  if (opts?.compact) {
    return `${pct}%`;
  }
  return `${pct}% per sem/tri`;
}

/**
 * Converts a per-term course fee into an annual figure:
 * 2 terms/year for SEMESTER courses, 3 terms/year for TRIMESTER courses.
 */
export function calculateAnnualTuition(
  feeAmount: number | null | undefined,
  termType: string | null | undefined,
): {
  annualTuition: number;
  termsPerYear: number;
  termLabel: "semester" | "trimester";
  hasFee: boolean;
} {
  const termsPerYear = termType === "TRIMESTER" ? 3 : 2;
  const termLabel = termType === "TRIMESTER" ? "trimester" : "semester";
  if (
    feeAmount === null ||
    feeAmount === undefined ||
    !Number.isFinite(Number(feeAmount)) ||
    Number(feeAmount) < 0
  ) {
    return { annualTuition: 0, termsPerYear, termLabel, hasFee: false };
  }
  return {
    annualTuition: Number(feeAmount) * termsPerYear,
    termsPerYear,
    termLabel,
    hasFee: true,
  };
}

/**
 * Applies a scholarship concession to annual tuition.
 * Business rule: for FLAT scholarships, if the flat amount exceeds annual tuition,
 * the excess (`cappedExcess`) is discarded — tuition floors at 0 and never reduces other expenses.
 */
export function calculateScholarshipConcession(
  annualTuition: number,
  scholarship: ScholarshipAmountFields | null | undefined,
): {
  concession: number;
  postTuition: number;
  cappedExcess: number;
  amountType: ScholarshipAmountType | null;
} {
  const safeTuition = Math.max(0, Number.isFinite(annualTuition) ? annualTuition : 0);
  if (!scholarship) {
    return {
      concession: 0,
      postTuition: safeTuition,
      cappedExcess: 0,
      amountType: null,
    };
  }

  const type = normalizeAmountType(scholarship.amountType);
  if (type === "FLAT") {
    const raw = Math.max(0, Number(scholarship.flatAmount ?? 0));
    const concession = Math.min(safeTuition, raw);
    const postTuition = Math.max(0, safeTuition - concession);
    const cappedExcess = Math.max(0, raw - safeTuition);
    return {
      concession,
      postTuition,
      cappedExcess,
      amountType: "FLAT",
    };
  }

  const pct = Math.min(100, Math.max(0, Number(scholarship.percentage ?? 0)));
  const concession = (safeTuition * pct) / 100;
  const postTuition = Math.max(0, safeTuition - concession);
  return {
    concession,
    postTuition,
    cappedExcess: 0,
    amountType: "PERCENTAGE",
  };
}

export const COMMON_CURRENCIES = [
  "USD",
  "INR",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
  "AED",
  "JPY",
] as const;
