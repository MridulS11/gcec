"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";
import { InviteNotifications } from "./InviteNotifications";
import { AuthenticatorOnboardingModal } from "./AuthenticatorOnboardingModal";
import { ActiveSessionsModal } from "./ActiveSessionsModal";
import { RevealableInput } from "./RevealableInput";
import { CopyIconButton, ProfileDetailsSection } from "./PortalProfileInfo";
import { showSnackbar } from "@/lib/snackbar";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";

interface PortalHeaderActionsProps {
  name: string;
  email: string;
  role: string;
  portalLabel: string;
  logoutRedirect: string;
  requireMfa?: boolean;
}

function getInitials(name: string, email: string): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function PortalHeaderActions({
  name,
  email,
  role,
  portalLabel,
  logoutRedirect,
  requireMfa = false,
}: PortalHeaderActionsProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<
    "loading" | "connected" | "disconnected"
  >("loading");
  const [onboardModalOpen, setOnboardModalOpen] = useState(false);
  const [sessionsModalOpen, setSessionsModalOpen] = useState(false);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);
  const [disconnectCode, setDisconnectCode] = useState("");
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const {
    fieldErrors: disconnectFieldErrors,
    scheduleValidation: scheduleDisconnectValidation,
    validateAll: validateDisconnectAll,
    clearErrors: clearDisconnectErrors,
  } = useDelayedFieldValidation<"disconnectCode">({
    disconnectCode: () => {
      const cleaned = disconnectCode.replace(/\D/g, "");
      if (cleaned.length !== 6) {
        return "Please enter the 6-digit code from your authenticator app.";
      }
      return undefined;
    },
  });
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    const url = new URL(window.location.href);
    const wantsOnboard = url.searchParams.get("onboardAuth") === "1";
    if (url.searchParams.has("onboardAuth")) {
      url.searchParams.delete("onboardAuth");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }

    fetch("/api/auth/authenticator/status", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          connected?: boolean;
          photoUrl?: string | null;
        };
      })
      .then((data) => {
        if (!active || !data) return;
        const isConnected = Boolean(data.connected);
        setAuthStatus(isConnected ? "connected" : "disconnected");
        setPhotoUrl(
          typeof data.photoUrl === "string" && data.photoUrl.trim()
            ? data.photoUrl.trim()
            : null,
        );
        if (!isConnected && wantsOnboard) {
          setOnboardModalOpen(true);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      showSnackbar("Signed out safely.", "info");
      router.push(logoutRedirect);
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  async function handleDisconnectSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = disconnectCode.replace(/\D/g, "");
    const result = validateDisconnectAll(["disconnectCode"]);
    if (!result.valid) {
      setDisconnectError(
        result.firstError ||
          "Please enter the 6-digit code from your authenticator app.",
      );
      return;
    }
    setDisconnectError(null);
    setDisconnecting(true);
    try {
      const res = await fetch("/api/auth/authenticator/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleaned }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg =
          data.error || "Could not disconnect. Enter the newest 6-digit code from your authenticator app.";
        setDisconnectError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setAuthStatus("disconnected");
      setDisconnectModalOpen(false);
      setDisconnectCode("");
      setDisconnectError(null);
      showSnackbar("Authenticator app disconnected.", "info");
    } finally {
      setDisconnecting(false);
    }
  }

  const initials = getInitials(name, email);

  return (
    <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
      <ThemeToggle />
      <InviteNotifications />

      {/* Hover-Expanding Profile Menu */}
      <div
        className="relative"
        onMouseEnter={() => setMenuOpen(true)}
        onMouseLeave={() => setMenuOpen(false)}
      >
        <button
          type="button"
          aria-label="Profile menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-brand text-xs font-bold text-amber-300 shadow-2xs transition-colors hover:border-amber-400/70 dark:border-slate-700"
        >
          {photoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={photoUrl}
              alt={name || email}
              className="h-full w-full object-cover"
            />
          ) : (
            <span>{initials}</span>
          )}
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-full z-40 w-[min(19rem,calc(100vw-1rem))] pt-2">
            <div className="ui-pop max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-sm border border-slate-200 bg-white p-3.5 shadow-xl shadow-slate-900/15 dark:border-slate-700 dark:bg-slate-900">
              {/* Identity Header */}
              <div className="flex items-start gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand text-sm font-bold text-amber-300">
                  {photoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={photoUrl}
                      alt={name || email}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-brand dark:text-slate-100">
                    {name || "User"}
                  </p>
                  <div className="flex min-w-0 items-center gap-1">
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {email}
                    </p>
                    {email && <CopyIconButton value={email} label="email" />}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-sm bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {portalLabel}
                    </span>
                    <span className="truncate rounded-sm bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                      {role}
                    </span>
                  </div>
                </div>
              </div>

              <ProfileDetailsSection />

              {/* Authenticator App Section */}
              <div className="border-b border-slate-100 py-3 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-400">
                  Two-Factor Security
                </p>
                {authStatus === "loading" ? (
                  <p className="mt-1.5 text-xs text-slate-400">
                    Checking authenticator status...
                  </p>
                ) : authStatus === "connected" ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Authenticator Connected
                    </div>
                    {requireMfa ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setOnboardModalOpen(true);
                        }}
                        className="w-full rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-center text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300 dark:hover:bg-blue-950/60"
                      >
                        Replace Authenticator
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setDisconnectCode("");
                          setDisconnectError(null);
                          clearDisconnectErrors();
                          setDisconnectModalOpen(true);
                        }}
                        className="w-full rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5 text-center text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400 dark:hover:bg-red-950/60"
                      >
                        Disconnect Authenticator
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                      <span className="h-2 w-2 rounded-full bg-amber-500" />
                      Authenticator Not Connected
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setOnboardModalOpen(true);
                      }}
                      className="w-full rounded-lg bg-brand px-3 py-1.5 text-center text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      Connect Authenticator App
                    </button>
                  </div>
                )}
              </div>

              {/* Logout & Sessions */}
              <div className="space-y-1.5 pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setSessionsModalOpen(true);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Active Sessions
                </button>
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleLogout()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <svg aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="h-3.5 w-3.5"
                  >
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  {loggingOut ? "Logging out..." : "Logout"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Authenticator Setup Modal */}
      <AuthenticatorOnboardingModal
        open={onboardModalOpen}
        allowSkip
        onSkipOrClose={() => setOnboardModalOpen(false)}
        onConnected={() => {
          setAuthStatus("connected");
          setOnboardModalOpen(false);
        }}
      />

      {/* Disconnect Authenticator Verification Modal */}
      {disconnectModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-brand dark:text-slate-100">
              Disconnect Authenticator App
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              For your security, enter the current 6-digit verification code
              from your authenticator app to confirm disconnecting it.
            </p>
            <form
              onSubmit={handleDisconnectSubmit}
              noValidate
              className="mt-4 space-y-3"
            >
              <div>
                <label htmlFor="field-portalheaderactions-354" className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                  6-Digit Authenticator Code
                </label>
                <div className="mt-1">
                  <RevealableInput id="field-portalheaderactions-354"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={6}
                    centeredMono
                    value={disconnectCode}
                    onChange={(val) => {
                      setDisconnectCode(val.replace(/\D/g, "").slice(0, 6));
                      if (disconnectError) setDisconnectError(null);
                      scheduleDisconnectValidation("disconnectCode");
                    }}
                    placeholder="000000"
                    error={disconnectFieldErrors.disconnectCode}
                  />
                  <p className="mt-1 text-xs text-slate-600">Enter the 6-digit code.</p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDisconnectModalOpen(false);
                    setDisconnectCode("");
                    setDisconnectError(null);
                    clearDisconnectErrors();
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={disconnecting || disconnectCode.length !== 6}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {disconnecting ? "Verifying..." : "Verify & Disconnect"}
                </button>
              </div>
              {disconnectError && (
                <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
                  {disconnectError}
                </p>
              )}
            </form>
          </div>
        </div>
      )}
      <ActiveSessionsModal
        open={sessionsModalOpen}
        logoutRedirect={logoutRedirect}
        onClose={() => setSessionsModalOpen(false)}
      />
    </div>
  );
}
