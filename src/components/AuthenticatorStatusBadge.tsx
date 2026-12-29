"use client";

import { useEffect, useState } from "react";
import { AuthenticatorOnboardingModal } from "./AuthenticatorOnboardingModal";

interface AuthenticatorStatusBadgeProps {
  autoOpenModal?: boolean;
  dark?: boolean;
}

export function AuthenticatorStatusBadge({
  autoOpenModal = false,
  dark = false,
}: AuthenticatorStatusBadgeProps) {
  const [status, setStatus] = useState<
    "loading" | "connected" | "disconnected"
  >("loading");
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const url = new URL(window.location.href);
    const wantsOnboard =
      autoOpenModal || url.searchParams.get("onboardAuth") === "1";
    if (url.searchParams.has("onboardAuth")) {
      url.searchParams.delete("onboardAuth");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }

    fetch("/api/auth/authenticator/status", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { connected?: boolean };
      })
      .then((data) => {
        if (!active || !data) return;
        const isConnected = Boolean(data.connected);
        setStatus(isConnected ? "connected" : "disconnected");
        if (!isConnected && wantsOnboard) {
          setModalOpen(true);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [autoOpenModal]);

  if (status === "loading") {
    return null;
  }

  return (
    <>
      {status === "connected" ? (
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
          <svg aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-emerald-600"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9.5 12.5l1.75 1.75L15 10.5"
            />
          </svg>
          <span>Authenticator Connected</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="mt-3 flex w-full items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-left transition-colors hover:bg-amber-100"
        >
          <svg aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold leading-tight text-amber-950">
              Authenticator not connected
            </span>
            <span className="mt-0.5 block text-xs font-medium text-amber-800">
              Click to connect your app →
            </span>
          </span>
        </button>
      )}

      <AuthenticatorOnboardingModal
        open={modalOpen}
        allowSkip
        dark={dark}
        onSkipOrClose={() => setModalOpen(false)}
        onConnected={() => {
          setStatus("connected");
          setModalOpen(false);
        }}
      />
    </>
  );
}
