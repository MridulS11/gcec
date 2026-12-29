"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { showSnackbar } from "@/lib/snackbar";

/** Display details a workspace hands to the header's profile menu. */
export interface PortalProfileDetails {
  heading: string;
  name: string;
  photoUrl?: string | null;
  status?: string;
  rows: [label: string, value: string][];
}

let current: PortalProfileDetails | null = null;
const listeners = new Set<() => void>();

function publish(next: PortalProfileDetails | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function CopyIconButton({
  value,
  label,
}: {
  value: string;
  label: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      showSnackbar(`Copied ${label} to clipboard.`, "info");
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1600);
    } catch {
      showSnackbar(`Unable to copy ${label}.`, "error");
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={`Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-slate-100 hover:text-brand focus-visible:outline-2 focus-visible:outline-brand dark:hover:bg-slate-800 dark:hover:text-slate-200"
    >
      {copied ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-3.5 w-3.5"
        >
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
}

export function PublishProfileDetails(details: PortalProfileDetails) {
  const serialized = JSON.stringify(details);
  useEffect(() => {
    publish(JSON.parse(serialized) as PortalProfileDetails);
    return () => publish(null);
  }, [serialized]);
  return null;
}

export function ProfileDetailsSection() {
  const details = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  if (!details) return null;

  return (
    <section className="border-b border-slate-100 py-3 dark:border-slate-800">
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {details.heading}
      </p>
      <div className="mt-2 flex items-center gap-3">
        {details.photoUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={details.photoUrl}
            alt=""
            className="h-12 w-12 shrink-0 rounded-sm border border-slate-200 object-cover dark:border-slate-700"
          />
        )}
        <div className="min-w-0">
          <p className="font-display text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {details.name}
          </p>
          {details.status && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {details.status}
            </p>
          )}
        </div>
      </div>
      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {details.rows.map(([label, value]) => {
          const normalized = label.trim().toLowerCase();
          const copyable =
            Boolean(value.trim()) &&
            (normalized === "address" || normalized === "email");
          return (
            <div key={label} className="contents">
              <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
              {copyable ? (
                <dd className="flex min-w-0 items-start justify-between gap-1.5">
                  <span className="min-w-0 break-words font-semibold text-slate-800 dark:text-slate-200">
                    {value}
                  </span>
                  <CopyIconButton value={value} label={normalized} />
                </dd>
              ) : (
                <dd className="min-w-0 break-words font-semibold text-slate-800 dark:text-slate-200">
                  {value}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
    </section>
  );
}
