"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface PendingInvite {
  id: number;
  designation: string;
  instituteName: string;
  instituteCode: string;
  location: string;
}

export function InviteNotifications() {
  const router = useRouter();
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [activeInvite, setActiveInvite] = useState<PendingInvite | null>(null);
  const [acceptStep, setAcceptStep] = useState<"REVIEW" | "PERSONAL_INFO">(
    "REVIEW",
  );
  const [fullName, setFullName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadInvites = useCallback(async () => {
    try {
      const res = await fetch("/api/invitations/my");
      const data = await res.json();
      if (res.ok && Array.isArray(data.invitations)) {
        setInvites(data.invitations);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/invitations/my")
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (active && ok && Array.isArray(data.invitations)) {
          setInvites(data.invitations);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  function openInviteModal(inv: PendingInvite) {
    setActiveInvite(inv);
    setAcceptStep("REVIEW");
    setFullName("");
    setAddress("");
    setPhone("");
    setFormError(null);
    setListOpen(false);
  }

  async function handleRespond(action: "ACCEPT" | "REJECT") {
    if (!activeInvite) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const payload =
        action === "ACCEPT"
          ? {
              invitationId: activeInvite.id,
              action: "ACCEPT",
              fullName,
              address,
              phone,
            }
          : {
              invitationId: activeInvite.id,
              action: "REJECT",
            };

      const res = await fetch("/api/invitations/my", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to submit response.");
        return;
      }
      setActiveInvite(null);
      setAcceptStep("REVIEW");
      setListOpen(false);
      await loadInvites();
      router.refresh();
      if (
        action === "ACCEPT" &&
        (window.location.pathname.startsWith("/institute") ||
          window.location.pathname.startsWith("/a2a"))
      ) {
        window.location.reload();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative">
      {/* Top-Right Notification Bell */}
      <button
        type="button"
        aria-label="Institute Notifications"
        onClick={() => {
          if (invites.length === 1) {
            openInviteModal(invites[0]);
          } else {
            setListOpen((prev) => !prev);
          }
        }}
        className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="h-4 w-4"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {invites.length > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950">
            {invites.length}
          </span>
        )}
      </button>

      {/* Dropdown List when multiple invites or empty */}
      {listOpen && (
        <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <p className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Notifications
          </p>
          {invites.length === 0 ? (
            <p className="px-2.5 py-3 text-xs text-slate-500">
              No pending institute invitations.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {invites.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => openInviteModal(inv)}
                  className="block w-full rounded-lg px-2.5 py-2 text-left hover:bg-slate-50"
                >
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    Invite: {inv.instituteName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {inv.designation} · Click to respond
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Accept / Reject + Personal Info Dialog Box */}
      {activeInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <span className="rounded-md bg-amber-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-900">
              {acceptStep === "REVIEW"
                ? "Institute Membership Invitation"
                : "Step 2 · Personal Information"}
            </span>

            {acceptStep === "REVIEW" ? (
              <>
                <h2 className="font-display mt-3 text-xl font-semibold text-[#0B1F3A]">
                  Accept or Reject Invitation?
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  You have been invited to join an onboarded institute on the
                  A2A Portal.
                </p>

                <dl className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="flex justify-between gap-4">
                    <dt className="font-medium text-slate-500">
                      Institute Name
                    </dt>
                    <dd className="text-right font-bold text-[#0B1F3A]">
                      {activeInvite.instituteName} ({activeInvite.instituteCode}
                      )
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="font-medium text-slate-500">Location</dt>
                    <dd className="text-right font-semibold text-slate-800">
                      {activeInvite.location}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="font-medium text-slate-500">Designation</dt>
                    <dd className="text-right font-semibold text-blue-700">
                      {activeInvite.designation}
                    </dd>
                  </div>
                </dl>

                {formError && (
                  <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {formError}
                  </p>
                )}

                <div className="mt-6 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setActiveInvite(null)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRespond("REJECT")}
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setFormError(null);
                      setAcceptStep("PERSONAL_INFO");
                    }}
                    className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                  >
                    Accept
                  </button>
                </div>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRespond("ACCEPT");
                }}
                className="mt-3 space-y-4"
              >
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#0B1F3A]">
                    Complete Your Profile
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Enter your personal details before joining{" "}
                    <span className="font-semibold text-[#0B1F3A]">
                      {activeInvite.instituteName}
                    </span>
                    .
                  </p>
                </div>

                {formError && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {formError}
                  </p>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Dr. Ananya Sharma"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Contact Number
                  </label>
                  <input
                    type="tel"
                    required
                    minLength={6}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Address
                  </label>
                  <textarea
                    rows={2}
                    required
                    minLength={4}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Residential or office address"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setFormError(null);
                      setAcceptStep("REVIEW");
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    ← Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                  >
                    {submitting ? "Joining..." : "Confirm & Join Institute"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
