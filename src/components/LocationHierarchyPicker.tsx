"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  getCitiesForState,
  getSeededCountries,
  getStatesForCountry,
  lookupSeededPincode,
} from "@/lib/locations";
import { useDebouncedValue } from "@/lib/use-debounced-value";

interface LocationHierarchyPickerProps {
  country: string;
  state: string;
  city: string;
  pincode: string;
  onCountryChange: (val: string) => void;
  onStateChange: (val: string) => void;
  onCityChange: (val: string) => void;
  onPincodeChange: (val: string) => void;
  required?: boolean;
  errors?: {
    pincode?: string;
    country?: string;
    state?: string;
    city?: string;
  };
}

export function LocationHierarchyPicker({
  country,
  state,
  city,
  pincode,
  onCountryChange,
  onStateChange,
  onCityChange,
  onPincodeChange,
  required = true,
  errors,
}: LocationHierarchyPickerProps) {
  const [fillWithPincode, setFillWithPincode] = useState(true);
  const [lookupStatus, setLookupStatus] = useState<
    "idle" | "loading" | "found" | "not_found"
  >("idle");
  const [resolvedLabel, setResolvedLabel] = useState<string>("");
  const debouncedPincode = useDebouncedValue(pincode, 350);
  const lastAutoFilledRef = useRef<string>("");
  const countryRef = useRef(country);
  const callbacksRef = useRef({
    onCountryChange,
    onStateChange,
    onCityChange,
  });

  useEffect(() => {
    countryRef.current = country;
  }, [country]);

  useEffect(() => {
    callbacksRef.current = {
      onCountryChange,
      onStateChange,
      onCityChange,
    };
  }, [onCountryChange, onStateChange, onCityChange]);

  const countryOptions = useMemo(() => {
    const seeded = getSeededCountries();
    if (
      country &&
      !seeded.some((c) => c.toLowerCase() === country.trim().toLowerCase())
    ) {
      return [country, ...seeded];
    }
    return seeded;
  }, [country]);

  const stateOptions = useMemo(() => {
    const seeded = getStatesForCountry(country);
    if (
      state &&
      !seeded.some((s) => s.toLowerCase() === state.trim().toLowerCase())
    ) {
      return [state, ...seeded];
    }
    return seeded;
  }, [country, state]);

  const cityOptions = useMemo(() => {
    const seeded = getCitiesForState(country, state);
    if (
      city &&
      !seeded.some((c) => c.toLowerCase() === city.trim().toLowerCase())
    ) {
      return [city, ...seeded];
    }
    return seeded;
  }, [country, state, city]);

  useEffect(() => {
    if (!fillWithPincode) {
      const id = setTimeout(() => {
        setLookupStatus("idle");
        setResolvedLabel("");
      }, 0);
      return () => clearTimeout(id);
    }

    const trimmed = debouncedPincode.trim();
    if (trimmed.length < 4) {
      lastAutoFilledRef.current = "";
      const id = setTimeout(() => {
        setLookupStatus("idle");
        setResolvedLabel("");
      }, 0);
      return () => clearTimeout(id);
    }

    const normalizedKey = trimmed.toUpperCase().replace(/\s+/g, "");
    if (lastAutoFilledRef.current === normalizedKey) {
      return;
    }

    let active = true;
    const controller = new AbortController();

    const applyMatch = (match: {
      country: string;
      state: string;
      city: string;
    }) => {
      if (!active) return;
      lastAutoFilledRef.current = normalizedKey;
      callbacksRef.current.onCountryChange(match.country);
      callbacksRef.current.onStateChange(match.state);
      callbacksRef.current.onCityChange(match.city);
      setResolvedLabel(`${match.city}, ${match.state}, ${match.country}`);
      setLookupStatus("found");
    };

    const timer = setTimeout(() => {
      const localMatch = lookupSeededPincode(trimmed, countryRef.current);
      if (localMatch) {
        applyMatch(localMatch);
        return;
      }

      setLookupStatus("loading");
      const params = new URLSearchParams({ code: trimmed });
      if (countryRef.current.trim()) {
        params.set("country", countryRef.current.trim());
      }

      fetch(`/api/locations/pincode?${params.toString()}`, {
        signal: controller.signal,
        cache: "no-store",
      })
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as {
            found?: boolean;
            country?: string;
            state?: string;
            city?: string;
          };
        })
        .then((data) => {
          if (!active) return;
          if (data?.found && data.country && data.state && data.city) {
            applyMatch({
              country: data.country,
              state: data.state,
              city: data.city,
            });
          } else {
            setResolvedLabel("");
            setLookupStatus("not_found");
          }
        })
        .catch(() => {
          if (!active || controller.signal.aborted) return;
          setResolvedLabel("");
          setLookupStatus("not_found");
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [debouncedPincode, fillWithPincode]);

  const inputBorder = (err?: string) =>
    err
      ? "border-red-500 ring-1 ring-red-500/30 focus:border-red-600"
      : "border-slate-300 focus:border-blue-600 dark:border-slate-700";

  return (
    <div className="space-y-2">
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand dark:text-slate-200">
        <input
          type="checkbox"
          checked={fillWithPincode}
          onChange={(e) => {
            const next = e.target.checked;
            setFillWithPincode(next);
            if (next) {
              lastAutoFilledRef.current = "";
            } else {
              setLookupStatus("idle");
              setResolvedLabel("");
            }
          }}
          className="h-3.5 w-3.5 rounded accent-brand"
        />
        <span>Fill location automatically with Pincode</span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Pincode / Postal Code FIRST (auto-fills Country, State, City if not manually set) */}
        <div>
          <label htmlFor="field-locationhierarchypicker-224" className="block text-xs font-bold text-slate-600">
            Pincode / Postal Code
          </label>
          <input id="field-locationhierarchypicker-224"
            type="text"
            required={required}
            value={pincode}
            onChange={(e) => {
              onPincodeChange(e.target.value);
              if (!e.target.value.trim()) {
                lastAutoFilledRef.current = "";
                setLookupStatus("idle");
                setResolvedLabel("");
              }
            }}
            placeholder="e.g. 110001 or 95814"
            aria-invalid={Boolean(errors?.pincode)}
            className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100 ${inputBorder(errors?.pincode)}`}
          />
          {errors?.pincode && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
              {errors.pincode}
            </p>
          )}
        </div>

        {/* 2. Country */}
        <div>
          <label htmlFor="field-locationhierarchypicker-252" className="block text-xs font-bold text-slate-600">
            Country
          </label>
          <select id="field-locationhierarchypicker-252"
            required={required}
            value={country}
            onChange={(e) => {
              const nextVal = e.target.value;
              onCountryChange(nextVal);
              onStateChange("");
              onCityChange("");
              setLookupStatus("idle");
              setResolvedLabel("");
            }}
            aria-invalid={Boolean(errors?.country)}
            className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100 ${inputBorder(errors?.country)}`}
          >
            <option value="">Select Country</option>
            {countryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {errors?.country && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
              {errors.country}
            </p>
          )}
        </div>

        {/* 3. State (locked until Country is selected) */}
        <div>
          <label htmlFor="field-locationhierarchypicker-285" className="block text-xs font-bold text-slate-600">
            State
          </label>
          <select id="field-locationhierarchypicker-285"
            required={required}
            disabled={!country}
            value={state}
            onChange={(e) => {
              onStateChange(e.target.value);
              onCityChange("");
              setLookupStatus("idle");
              setResolvedLabel("");
            }}
            aria-invalid={Boolean(errors?.state)}
            className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500 ${inputBorder(errors?.state)}`}
          >
            <option value="">
              {country ? "Select State" : "Select Country first"}
            </option>
            {stateOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {errors?.state && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
              {errors.state}
            </p>
          )}
        </div>

        {/* 4. City (locked until State is selected) */}
        <div>
          <label htmlFor="field-locationhierarchypicker-319" className="block text-xs font-bold text-slate-600">
            City
          </label>
          <select id="field-locationhierarchypicker-319"
            required={required}
            disabled={!country || !state}
            value={city}
            onChange={(e) => {
              onCityChange(e.target.value);
              setLookupStatus("idle");
              setResolvedLabel("");
            }}
            aria-invalid={Boolean(errors?.city)}
            className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500 ${inputBorder(errors?.city)}`}
          >
            <option value="">
              {!country
                ? "Select Country first"
                : !state
                  ? "Select State first"
                  : "Select City"}
            </option>
            {cityOptions.map((ct) => (
              <option key={ct} value={ct}>
                {ct}
              </option>
            ))}
          </select>
          {errors?.city && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
              {errors.city}
            </p>
          )}
        </div>
      </div>

      <div className="min-h-[16px] text-xs">
        {!fillWithPincode ? (
          <p className="text-slate-500">
            Manual location mode — entering or updating the pincode will not
            change Country, State, or City.
          </p>
        ) : lookupStatus === "loading" ? (
          <p className="text-blue-700 dark:text-blue-400">
            Looking up pincode...
          </p>
        ) : lookupStatus === "found" && resolvedLabel ? (
          <p className="font-medium text-emerald-700 dark:text-emerald-400">
            Auto-filled from pincode: {resolvedLabel}
          </p>
        ) : lookupStatus === "not_found" ? (
          <p className="text-slate-500">
            Pincode not recognized automatically. Please select Country, State,
            and City manually.
          </p>
        ) : (
          !country && (
            <p className="text-slate-500">
              Enter a Pincode to automatically update Country, State, and City.
            </p>
          )
        )}
      </div>
    </div>
  );
}
