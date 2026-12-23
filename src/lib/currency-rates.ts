export const EXPENSE_CURRENCIES = [
  "USD",
  "INR",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
  "AED",
  "JPY",
  "CHF",
  "CNY",
  "NZD",
  "MYR",
  "SAR",
  "KRW",
  "HKD",
  "SEK",
  "NOK",
  "ZAR",
  "BRL",
  "MXN",
] as const;

/**
 * Fallback reference rates per 1 USD (used if live FX endpoint is unavailable).
 */
export const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  INR: 84.5,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.39,
  AUD: 1.54,
  SGD: 1.34,
  AED: 3.67,
  JPY: 152.0,
  CHF: 0.88,
  CNY: 7.24,
  NZD: 1.69,
  MYR: 4.46,
  SAR: 3.75,
  KRW: 1390,
  HKD: 7.78,
  SEK: 10.8,
  NOK: 11.0,
  ZAR: 18.1,
  BRL: 5.8,
  MXN: 20.1,
};

/** Converts an amount between two currencies via USD as the pivot base currency. */
export function convertCurrency(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rates: Record<string, number>,
): number {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const from = (fromCurrency || "USD").toUpperCase();
  const to = (toCurrency || "USD").toUpperCase();
  if (from === to) return safeAmount;

  const fromRate = rates[from] ?? FALLBACK_USD_RATES[from];
  const toRate = rates[to] ?? FALLBACK_USD_RATES[to];
  if (!fromRate || !toRate || fromRate <= 0) {
    return safeAmount;
  }

  const usdAmount = safeAmount / fromRate;
  return usdAmount * toRate;
}
