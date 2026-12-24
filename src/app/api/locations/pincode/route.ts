import { NextRequest, NextResponse } from "next/server";
import { getCountryCodeByName, lookupSeededPincode } from "@/lib/locations";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";

interface IndiaPostResponse {
  Status?: string;
  PostOffice?: Array<{
    Name?: string;
    Block?: string;
    District?: string;
    State?: string;
  }> | null;
}

interface ZippopotamResponse {
  country?: string;
  places?: Array<{
    "place name"?: string;
    state?: string;
  }>;
}

export async function GET(req: NextRequest) {
  const rawCode = req.nextUrl.searchParams.get("code")?.trim() ?? "";
  const rawCountry = req.nextUrl.searchParams.get("country")?.trim() ?? "";

  if (rawCode.length < 3) {
    return NextResponse.json({ found: false });
  }

  // 1. Check local seeded pincode map first
  const seeded = lookupSeededPincode(rawCode, rawCountry);
  if (seeded) {
    return NextResponse.json({
      found: true,
      source: "seeded",
      ...seeded,
    });
  }

  // Rate-limit outbound postal API lookups to prevent abuse.
  const clientIp = getClientIp(req);
  const ipLimit = await consumeRateLimit({
    key: `ip:pincode:${clientIp}`,
    maxAttempts: 40,
    windowSec: 300,
    lockoutSec: 300,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        found: false,
        error: "Too many pincode lookups. Please try again shortly.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  // 2. India Post API for 6-digit Indian PIN codes
  if (/^[1-9]\d{5}$/.test(rawCode)) {
    try {
      const res = await fetch(
        `https://api.postalpincode.in/pincode/${encodeURIComponent(rawCode)}`,
        { signal: AbortSignal.timeout(4000) },
      );
      if (res.ok) {
        const json = (await res.json()) as IndiaPostResponse[];
        const firstOffice = json?.[0]?.PostOffice?.[0];
        if (json?.[0]?.Status === "Success" && firstOffice?.State) {
          const city =
            firstOffice.District?.trim() ||
            firstOffice.Block?.trim() ||
            firstOffice.Name?.trim() ||
            "";
          if (city) {
            return NextResponse.json({
              found: true,
              source: "india_post",
              pincode: rawCode,
              country: "India",
              state: firstOffice.State.trim(),
              city,
            });
          }
        }
      }
    } catch {
      // Fall through silently
    }
  }

  // 3. Zippopotam API fallback for US 5-digit or country-scoped postal codes
  const countryCode =
    getCountryCodeByName(rawCountry) ||
    (/^\d{5}$/.test(rawCode) ? "us" : null);

  if (countryCode) {
    try {
      const res = await fetch(
        `https://api.zippopotam.us/${encodeURIComponent(countryCode)}/${encodeURIComponent(rawCode)}`,
        { signal: AbortSignal.timeout(4000) },
      );
      if (res.ok) {
        const json = (await res.json()) as ZippopotamResponse;
        const place = json?.places?.[0];
        if (json?.country && place?.state && place?.["place name"]) {
          return NextResponse.json({
            found: true,
            source: "zippopotam",
            pincode: rawCode,
            country: json.country.trim(),
            state: place.state.trim(),
            city: place["place name"].trim(),
          });
        }
      }
    } catch {
      // Fall through silently
    }
  }

  return NextResponse.json({ found: false });
}
