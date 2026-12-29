"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { showSnackbar } from "@/lib/snackbar";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";
import { ConfirmDeleteModal } from "./ActionModal";
import {
  formatPhoneDigitsForCountry,
  getPhoneRuleForCountry,
  getSeededCountries,
  validatePhoneForCountry,
} from "@/lib/locations";
import {
  deleteUploadedImages,
  ImageEditorModal,
  uploadEditedImage,
  type EditedImagePayload,
} from "./ImageEditorModal";

interface PendingInvite {
  id: number;
  designation: string;
  instituteName: string;
  instituteCode: string;
  location: string;
}

interface StudentOfferNotification {
  id: number;
  instituteName: string;
  instituteCode: string;
  scholarshipTitle: string | null;
  scholarshipPercentage: number | null;
  offeredAt: string | null;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  href: string;
  targetTab?: string;
  category:
    | "OFFER"
    | "REFERRAL"
    | "REVIEW"
    | "VERIFIED"
    | "INVITE"
    | "JOIN_REQUEST"
    | "PENDING_STUDENT"
    | "PENDING_INSTITUTE";
  inviteId?: number;
  offerId?: number;
  statusLabel?: string;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const READ_STORAGE_PREFIX = "gcec_notif_read_v1:";

function readStoredMap(userKey: string): Record<string, number> {
  if (typeof window === "undefined" || !userKey) return {};
  try {
    const raw = window.localStorage.getItem(`${READ_STORAGE_PREFIX}${userKey}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    const cutoff = Date.now() - SEVEN_DAYS_MS;
    const pruned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (typeof ts === "number" && ts >= cutoff) {
        pruned[k] = ts;
      }
    }
    return pruned;
  } catch {
    return {};
  }
}

function writeStoredMap(userKey: string, map: Record<string, number>) {
  if (typeof window === "undefined" || !userKey) return;
  try {
    window.localStorage.setItem(
      `${READ_STORAGE_PREFIX}${userKey}`,
      JSON.stringify(map),
    );
  } catch {
    // ignore storage quota errors
  }
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function InviteNotifications() {
  const router = useRouter();
  const [userKey, setUserKey] = useState("");
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [offers, setOffers] = useState<StudentOfferNotification[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [readMap, setReadMap] = useState<Record<string, number>>({});
  const [bellAnimating, setBellAnimating] = useState(false);
  const seenUnreadIdsRef = useRef<Set<string>>(new Set());
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [activeInvite, setActiveInvite] = useState<PendingInvite | null>(null);
  const [activeOffer, setActiveOffer] =
    useState<StudentOfferNotification | null>(null);
  const [acceptStep, setAcceptStep] = useState<"REVIEW" | "PERSONAL_INFO">(
    "REVIEW",
  );
  const [fullName, setFullName] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("India");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    fieldErrors,
    scheduleValidation,
    validateAll,
    setFieldError,
    clearErrors,
  } = useDelayedFieldValidation<"fullName" | "phone" | "address" | "photoUrl">({
    fullName: () => {
      if (activeInvite?.instituteCode !== "A2A-HQ") return undefined;
      if (fullName.trim().length < 2) return "Please enter your full name.";
      return undefined;
    },
    phone: () => {
      const check = validatePhoneForCountry(phone, phoneCountry);
      if (!check.valid) return check.error || "Please enter a valid contact number.";
      return undefined;
    },
    address: () =>
      address.trim().length < 4
        ? "Please enter your address (at least 4 characters)."
        : undefined,
    photoUrl: () => {
      if (!activeInvite || activeInvite.instituteCode === "A2A-HQ") return undefined;
      if (!photoUrl) return "Please upload your profile photo before joining.";
      return undefined;
    },
  });
  const [submitting, setSubmitting] = useState(false);
  const [rejectingOffer, setRejectingOffer] = useState(false);
  const [confirmRejectOffer, setConfirmRejectOffer] = useState(false);

  const triggerBellAlert = useCallback(() => {
    setBellAnimating(false);
    requestAnimationFrame(() => {
      setBellAnimating(true);
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
      animTimerRef.current = setTimeout(() => {
        setBellAnimating(false);
      }, 2050);
    });
  }, []);

  const applyPayload = useCallback(
    (data: {
      userKey?: string;
      invitations?: PendingInvite[];
      offers?: StudentOfferNotification[];
      notifications?: NotificationItem[];
    }) => {
      const nextKey = typeof data.userKey === "string" ? data.userKey : "";
      const nextInvites = Array.isArray(data.invitations)
        ? data.invitations
        : [];
      const nextOffers = Array.isArray(data.offers) ? data.offers : [];
      const nextNotifs = Array.isArray(data.notifications)
        ? data.notifications
        : [];

      const stored = nextKey ? readStoredMap(nextKey) : {};
      if (nextKey) {
        setUserKey(nextKey);
        setReadMap(stored);
      }
      setInvites(nextInvites);
      setOffers(nextOffers);
      setNotifications(nextNotifs);

      let foundNewUnread = false;
      for (const n of nextNotifs) {
        if (!stored[n.id] && !seenUnreadIdsRef.current.has(n.id)) {
          seenUnreadIdsRef.current.add(n.id);
          foundNewUnread = true;
        }
      }
      if (foundNewUnread) {
        triggerBellAlert();
      }
    },
    [triggerBellAlert],
  );

  const loadInvites = useCallback(async () => {
    try {
      const res = await fetch("/api/invitations/my", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        applyPayload(data);
      }
    } catch {
      // ignore transient errors
    }
  }, [applyPayload]);

  useEffect(() => {
    let active = true;
    const poll = () => {
      fetch("/api/invitations/my", { cache: "no-store" })
        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
        .then(({ ok, data }) => {
          if (active && ok) {
            applyPayload(data);
          }
        })
        .catch(() => {});
    };

    poll();
    const interval = setInterval(poll, 30_000);
    return () => {
      active = false;
      clearInterval(interval);
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
    };
  }, [applyPayload]);

  function markAsRead(id: string) {
    setReadMap((prev) => {
      if (prev[id]) return prev;
      const next = { ...prev, [id]: Date.now() };
      if (userKey) writeStoredMap(userKey, next);
      return next;
    });
  }

  function markAsUnread(id: string) {
    setReadMap((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      if (userKey) writeStoredMap(userKey, next);
      return next;
    });
  }

  function markAllAsRead() {
    const now = Date.now();
    const next: Record<string, number> = { ...readMap };
    for (const n of notifications) {
      next[n.id] = now;
    }
    setReadMap(next);
    if (userKey) writeStoredMap(userKey, next);
  }

  function handleNotificationClick(item: NotificationItem) {
    markAsRead(item.id);
    setListOpen(false);

    if (item.inviteId) {
      const matchedInvite = invites.find((inv) => inv.id === item.inviteId);
      if (matchedInvite) {
        openInviteModal(matchedInvite);
        return;
      }
    }

    if (item.offerId) {
      const matchedOffer = offers.find((o) => o.id === item.offerId);
      if (matchedOffer) {
        openOfferModal(matchedOffer);
        return;
      }
    }

    if (item.targetTab) {
      window.dispatchEvent(
        new CustomEvent("gcec:navigate-tab", {
          detail: { tab: item.targetTab },
        }),
      );
    }
    if (item.href) {
      router.push(item.href);
    }
  }

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readMap[n.id]).length,
    [notifications, readMap],
  );

  function openInviteModal(inv: PendingInvite) {
    setActiveOffer(null);
    setActiveInvite(inv);
    setAcceptStep("REVIEW");
    setFullName("");
    setAddress("");
    setPhone("");
    setPhotoUrl("");
    setUploadingPhoto(false);
    setFormError(null);
    setListOpen(false);
  }

  function openOfferModal(offer: StudentOfferNotification) {
    setActiveInvite(null);
    setActiveOffer(offer);
    setFormError(null);
    setListOpen(false);
  }

  async function handleAcceptStudentOffer() {
    if (!activeOffer) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ACCEPT_OFFER",
          referralId: activeOffer.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Failed to accept admission offer.";
        setFormError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setActiveOffer(null);
      setListOpen(false);
      const autoRejected = Number(data.autoRejectedCount) || 0;
      showSnackbar(
        autoRejected > 0
          ? `Admission offer accepted! ${autoRejected} other pending offer${autoRejected === 1 ? "" : "s"} automatically rejected.`
          : "Admission offer accepted!",
      );
      await loadInvites();
      router.refresh();
      if (window.location.pathname.startsWith("/student")) {
        window.location.reload();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRejectStudentOffer() {
    if (!activeOffer) return;
    setFormError(null);
    setRejectingOffer(true);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REJECT_OFFER",
          referralId: activeOffer.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Failed to reject admission offer.";
        setFormError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setConfirmRejectOffer(false);
      setActiveOffer(null);
      setListOpen(false);
      showSnackbar("Admission offer rejected.");
      await loadInvites();
      router.refresh();
      if (window.location.pathname.startsWith("/student")) {
        window.location.reload();
      }
    } finally {
      setRejectingOffer(false);
    }
  }

  function handleStaffPhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setFieldError("photoUrl", undefined);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFieldError("photoUrl", "Profile photo must be a JPG, PNG, or WEBP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFieldError("photoUrl", `Photo "${file.name}" exceeds the 5 MB limit.`);
      return;
    }

    setPendingPhotoFile(file);
  }

  async function handleConfirmStaffPhotoEdit(payload: EditedImagePayload) {
    setUploadingPhoto(true);
    setFieldError("photoUrl", undefined);
    try {
      const result = await uploadEditedImage({
        originalFile: payload.originalFile,
        processedBlob: payload.processedBlob,
        slot: "staff_photo",
      });
      setPhotoUrl(result.url);
      setFieldError("photoUrl", undefined);
      setPendingPhotoFile(null);
      showSnackbar("Profile photo processed & saved in WebP.");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Photo upload failed.";
      setFieldError("photoUrl", msg);
      setPendingPhotoFile(null);
      showSnackbar(msg, "error");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleRespond(action: "ACCEPT" | "REJECT") {
    if (!activeInvite) return;
    const isA2AInvite = activeInvite.instituteCode === "A2A-HQ";
    const phoneRule = getPhoneRuleForCountry(phoneCountry);

    if (action === "ACCEPT") {
      const result = validateAll(
        isA2AInvite
          ? ["fullName", "phone", "address"]
          : ["phone", "address", "photoUrl"],
      );
      if (!result.valid) {
        setFormError(result.firstError || "Please fix highlighted fields.");
        return;
      }
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const formattedFullPhone = `${phoneRule.dialCode} ${formatPhoneDigitsForCountry(phone, phoneCountry)}`;
      const payload =
        action === "ACCEPT"
          ? {
              invitationId: activeInvite.id,
              action: "ACCEPT",
              ...(isA2AInvite ? { fullName: fullName.trim() } : {}),
              address: address.trim(),
              phone: formattedFullPhone,
              photoUrl: !isA2AInvite ? photoUrl : undefined,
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
        const msg = data.error || "Failed to submit response.";
        setFormError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setActiveInvite(null);
      setAcceptStep("REVIEW");
      setListOpen(false);
      showSnackbar(
        action === "ACCEPT"
          ? "Invitation accepted."
          : "Invitation declined.",
      );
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
    <div
      className="relative"
      onMouseEnter={() => setListOpen(true)}
      onMouseLeave={() => setListOpen(false)}
    >
      {/* Top-Right Notification Bell */}
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setListOpen((prev) => !prev)}
        className={`relative inline-flex items-center justify-center rounded-lg border p-2 transition-colors duration-300 ${
          bellAnimating
            ? "animate-bell-alert border-amber-400 bg-amber-50 text-amber-500 shadow-sm shadow-amber-400/30 dark:border-amber-500/70 dark:bg-amber-950/40 dark:text-amber-400"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <svg aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="h-4 w-4"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-xs font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown List (hover bridge via pt-2) */}
      {listOpen && (
        <div className="absolute right-0 top-full z-40 w-[min(23rem,calc(100vw-1.5rem))] pt-2">
          <div className="ui-pop max-h-[75dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-1.5 pb-2 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Notifications
                </p>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  Last 7 days
                </span>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  Mark all read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="px-2 py-5 text-center text-xs text-slate-500">
                No notifications in the last 7 days.
              </p>
            ) : (
              <div className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
                {notifications.map((item) => {
                  const isRead = Boolean(readMap[item.id]);
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleNotificationClick(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleNotificationClick(item);
                        }
                      }}
                      className={`group flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2.5 text-left transition-colors ${
                        isRead
                          ? "opacity-75 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          : "bg-blue-50/50 hover:bg-blue-50 dark:bg-blue-950/25 dark:hover:bg-blue-950/40"
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          isRead
                            ? "bg-slate-300 dark:bg-slate-600"
                            : "bg-amber-500"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-xs ${
                            isRead
                              ? "font-medium text-slate-700 dark:text-slate-300"
                              : "font-bold text-brand dark:text-slate-100"
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-slate-500 dark:text-slate-400">
                          {item.message}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-400">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isRead) {
                                markAsUnread(item.id);
                              } else {
                                markAsRead(item.id);
                              }
                            }}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {isRead ? "Mark unread" : "Mark as read"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Accept / Reject + Personal Info Dialog Box */}
      {activeInvite && (
        <div className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2.5 sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
            <span className="rounded-md bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
              {acceptStep === "REVIEW"
                ? "Institute Membership Invitation"
                : "Step 2 · Personal Information"}
            </span>

            {acceptStep === "REVIEW" ? (
              <>
                <h2 className="font-display mt-3 text-xl font-semibold text-brand">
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
                    <dd className="text-right font-bold text-brand">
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
                  <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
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
                    className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                  >
                    Accept
                  </button>
                </div>
              </>
            ) : (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRespond("ACCEPT");
                }}
                className="mt-3 space-y-4"
              >
                <div>
                  <h2 className="font-display text-xl font-semibold text-brand">
                    Complete Your Profile
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Enter your personal details before joining{" "}
                    <span className="font-semibold text-brand">
                      {activeInvite.instituteName}
                    </span>
                    .
                  </p>
                </div>

                {activeInvite.instituteCode === "A2A-HQ" ? (
                  <div>
                    <label htmlFor="field-invitenotifications-753" className="block text-xs font-bold text-slate-600">
                      Full Name
                    </label>
                    <input id="field-invitenotifications-753"
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (formError) setFormError(null);
                        scheduleValidation("fullName");
                      }}
                      placeholder="e.g. Dr. Ananya Sharma"
                      className={`mt-1 w-full rounded-lg border px-3 py-2 text-xs focus:outline-none ${
                        fieldErrors.fullName
                          ? "border-red-500 ring-1 ring-red-500/30"
                          : "border-slate-300 focus:border-blue-600"
                      }`}
                    />
                    {fieldErrors.fullName && (
                      <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs text-slate-700">
                    Your account name will be attached to this institute profile
                    automatically.
                  </div>
                )}

                <div>
                  <label htmlFor="field-invitenotifications-787" className="block text-xs font-bold text-slate-600">
                    Contact Number
                  </label>
                  <div className="mt-1 grid grid-cols-[120px_1fr] gap-2">
                    <select id="field-invitenotifications-787"
                      value={phoneCountry}
                      onChange={(e) => {
                        const nextCountry = e.target.value;
                        setPhoneCountry(nextCountry);
                        setPhone((prev) =>
                          formatPhoneDigitsForCountry(prev, nextCountry),
                        );
                        if (formError) setFormError(null);
                        scheduleValidation("phone");
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs focus:border-blue-600 focus:outline-none"
                    >
                      {getSeededCountries().map((c) => (
                        <option key={c} value={c}>
                          {c} ({getPhoneRuleForCountry(c).dialCode})
                        </option>
                      ))}
                    </select>
                    <input aria-label={getPhoneRuleForCountry(phoneCountry).placeholder}
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => {
                        setPhone(
                          formatPhoneDigitsForCountry(
                            e.target.value,
                            phoneCountry,
                          ),
                        );
                        if (formError) setFormError(null);
                        scheduleValidation("phone");
                      }}
                      placeholder={getPhoneRuleForCountry(phoneCountry).placeholder}
                      className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-none ${
                        fieldErrors.phone
                          ? "border-red-500 ring-1 ring-red-500/30"
                          : "border-slate-300 focus:border-blue-600"
                      }`}
                    />
                  </div>
                  {fieldErrors.phone && (
                    <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="field-invitenotifications-840" className="block text-xs font-bold text-slate-600">
                    Address
                  </label>
                  <textarea id="field-invitenotifications-840"
                    rows={2}
                    required
                    minLength={4}
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      if (formError) setFormError(null);
                      scheduleValidation("address");
                    }}
                    placeholder="Residential or office address"
                    className={`mt-1 w-full rounded-lg border px-3 py-2 text-xs focus:outline-none ${
                      fieldErrors.address
                        ? "border-red-500 ring-1 ring-red-500/30"
                        : "border-slate-300 focus:border-blue-600"
                    }`}
                  />
                  {fieldErrors.address && (
                    <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.address}
                    </p>
                  )}
                </div>

                {activeInvite.instituteCode !== "A2A-HQ" && (
                  <div>
                    <label htmlFor="field-invitenotifications-869" className="block text-xs font-bold text-slate-600">
                      Profile Photo (Required · JPG / PNG / WEBP, max 5 MB)
                    </label>
                    <div
                      className={`mt-1.5 flex items-center gap-3 rounded-xl border bg-slate-50 p-2.5 ${
                        fieldErrors.photoUrl
                          ? "border-red-500 ring-1 ring-red-500/30"
                          : "border-slate-200"
                      }`}
                    >
                      {photoUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={photoUrl}
                          alt="Profile preview"
                          className="h-12 w-12 shrink-0 rounded-full border border-slate-300 object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-400">
                          Photo
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <input id="field-invitenotifications-869"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleStaffPhotoSelect}
                          disabled={uploadingPhoto}
                          className="block w-full text-xs text-slate-600 file:mr-2.5 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                        />
                        {uploadingPhoto && (
                          <p className="text-xs text-blue-700">
                            Uploading photo...
                          </p>
                        )}
                        {photoUrl && !uploadingPhoto && (
                          <button
                            type="button"
                            onClick={() => setConfirmRemovePhoto(true)}
                            className="text-xs font-semibold text-red-600 hover:underline"
                          >
                            Remove photo
                          </button>
                        )}
                      </div>
                    </div>
                    {fieldErrors.photoUrl && (
                      <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                        {fieldErrors.photoUrl}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setFormError(null);
                      clearErrors();
                      setAcceptStep("REVIEW");
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    ← Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                  >
                    {submitting ? "Joining..." : "Confirm & Join Institute"}
                  </button>
                </div>

                {formError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {formError}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      )}
      {/* Student Admission Offer Dialog Box */}
      {activeOffer && (
        <div className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2.5 sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
            <span className="rounded-md bg-purple-100 px-2.5 py-1 text-xs font-bold text-purple-900">
              Admission Offer Extended
            </span>
            <h2 className="font-display mt-3 text-xl font-semibold text-brand">
              Admission Offer from {activeOffer.instituteName}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Review your admission offer details below. Accepting an offer
              confirms your enrollment and declines other pending offers.
            </p>

            <dl className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="font-medium text-slate-500">Institute</dt>
                <dd className="text-right font-bold text-brand">
                  {activeOffer.instituteName} ({activeOffer.instituteCode})
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="font-medium text-slate-500">Scholarship</dt>
                <dd className="text-right font-semibold text-amber-800">
                  {activeOffer.scholarshipTitle
                    ? `${activeOffer.scholarshipTitle} (${activeOffer.scholarshipPercentage}%)`
                    : "Merit Seat (No Scholarship)"}
                </dd>
              </div>
              {activeOffer.offeredAt && (
                <div className="flex justify-between gap-4">
                  <dt className="font-medium text-slate-500">Offered On</dt>
                  <dd className="text-right font-semibold text-slate-800">
                    {new Date(activeOffer.offeredAt).toLocaleDateString()}
                  </dd>
                </div>
              )}
            </dl>

            {formError && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {formError}
              </p>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={submitting || rejectingOffer}
                onClick={() => setActiveOffer(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                disabled={submitting || rejectingOffer}
                onClick={() => setConfirmRejectOffer(true)}
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/50"
              >
                {rejectingOffer ? "Rejecting..." : "Reject Offer"}
              </button>
              <button
                type="button"
                disabled={submitting || rejectingOffer}
                onClick={handleAcceptStudentOffer}
                className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {submitting ? "Accepting..." : "Accept Offer"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ImageEditorModal
        file={pendingPhotoFile}
        preset="AVATAR_1_1"
        title="Adjust Your Profile Photo"
        uploading={uploadingPhoto}
        onCancel={() => setPendingPhotoFile(null)}
        onConfirm={handleConfirmStaffPhotoEdit}
      />
      <ConfirmDeleteModal
        open={confirmRemovePhoto}
        title="Remove Profile Photo"
        itemName="your uploaded profile photo"
        confirmLabel="Remove Photo"
        onCancel={() => setConfirmRemovePhoto(false)}
        onConfirm={() => {
          const urlToDelete = photoUrl;
          setPhotoUrl("");
          setConfirmRemovePhoto(false);
          void deleteUploadedImages([urlToDelete]);
        }}
      />
      <ConfirmDeleteModal
        open={confirmRejectOffer}
        title="Reject Admission Offer"
        itemName={
          activeOffer
            ? `the admission offer from ${activeOffer.instituteName}`
            : "this admission offer"
        }
        confirmLabel="Reject Offer"
        busy={rejectingOffer}
        onCancel={() => setConfirmRejectOffer(false)}
        onConfirm={() => void handleRejectStudentOffer()}
      />
    </div>
  );
}
