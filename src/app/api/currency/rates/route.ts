import { NextResponse } from "next/server";
import { FALLBACK_USD_RATES } from "@/lib/currency-rates";

// Cache live FX rates in memory for 6 hours to avoid excessive upstream calls.
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

let cachedRates: {
  rates: Record<string, number>;
  updatedAt: string;
  fetchedAtMs: number;
} | null = null;

/** Returns USD-based FX rates (live from open.er-api.com with bundled reference fallback). */
export async function GET() {
  if (cachedRates && Date.now() - cachedRates.fetchedAtMs < CACHE_TTL_MS) {
    return NextResponse.json({
      base: "USD",
      rates: cachedRates.rates,
      source: "live",
      updatedAt: cachedRates.updatedAt,
    });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: controller.signal,
      next: { revalidate: 21600 },
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`FX API responded ${res.status}`);
    }

    const data = (await res.json()) as {
      result?: string;
      rates?: Record<string, number>;
      time_last_update_utc?: string;
    };

    if (data.result === "success" && data.rates && typeof data.rates.USD === "number") {
      const merged: Record<string, number> = {
        ...FALLBACK_USD_RATES,
        ...data.rates,
      };
      cachedRates = {
        rates: merged,
        updatedAt: data.time_last_update_utc || new Date().toISOString(),
        fetchedAtMs: Date.now(),
      };
      return NextResponse.json({
        base: "USD",
        rates: merged,
        source: "live",
        updatedAt: cachedRates.updatedAt,
      });
    }
  } catch {
    // Fall back gracefully to bundled reference rates
  }

  return NextResponse.json({
    base: "USD",
    rates: FALLBACK_USD_RATES,
    source: "fallback",
    updatedAt: null,
  });
}
