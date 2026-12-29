"use client";

import { useEffect, useSyncExternalStore } from "react";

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
    <section className="border-b border-slate-100 py-3">
      <p className="text-xs font-semibold text-slate-500">{details.heading}</p>
      <div className="mt-2 flex items-center gap-3">
        {details.photoUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={details.photoUrl}
            alt=""
            className="h-12 w-12 shrink-0 rounded-sm border border-slate-200 object-cover"
          />
        )}
        <div className="min-w-0">
          <p className="font-display text-base font-semibold leading-snug text-slate-900">
            {details.name}
          </p>
          {details.status && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {details.status}
            </p>
          )}
        </div>
      </div>
      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {details.rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-slate-500">{label}</dt>
            <dd className="min-w-0 break-words font-semibold text-slate-800">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
