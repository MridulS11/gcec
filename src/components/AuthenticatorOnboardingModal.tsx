"use client";

import { useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";

interface AuthenticatorOnboardingModalProps {
  open: boolean;
  allowSkip?: boolean;
  mandatory?: boolean;
  title?: string;
  subtitle?: string;
  dark?: boolean;
  onSkipOrClose: () => void;
  onConnected: () => void;
}

type ModalStep = "CHOICE" | "SCAN";

export function AuthenticatorOnboardingModal({
  open,
  allowSkip = true,
  mandatory = false,
  title = "Set Up Authenticator App",
  subtitle = "Protect your account with time-based 6-digit verification codes from an authenticator app.",
  dark = false,
  onSkipOrClose,
  onConnected,
}: AuthenticatorOnboardingModalProps) {
  const [step, setStep] = useState<ModalStep>("CHOICE");
  const [loadingSetup, setLoadingSetup] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [manualKey, setManualKey] = useState<string>("");
  const [alreadyConnected, setAlreadyConnected] = useState(false);
  const [reauthMode, setReauthMode] = useState<"CODE" | "PASSWORD">("CODE");
  const [currentCode, setCurrentCode] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [showManualKey, setShowManualKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || step !== "SCAN" || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [open, step, secondsLeft]);

  if (!open) return null;

  function resetLocalState() {
    setStep("CHOICE");
    setLoadingSetup(false);
    setVerifying(false);
    setQrDataUrl("");
    setManualKey("");
    setAlreadyConnected(false);
    setReauthMode("CODE");
    setCurrentCode("");
    setCurrentPassword("");
    setShowManualKey(false);
    setCopiedKey(false);
    setSecondsLeft(0);
    setCode("");
    setError(null);
  }

  async function handleStartScan() {
    setError(null);
    setCode("");
    setCopiedKey(false);
    setLoadingSetup(true);
    try {
      const res = await fetch("/api/auth/authenticator/setup", {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.qrDataUrl) {
        const msg = data?.error || "Unable to generate authenticator QR code.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setQrDataUrl(data.qrDataUrl);
      setManualKey(data.manualKey || "");
      setAlreadyConnected(Boolean(data.alreadyConnected));
      setSecondsLeft(
        typeof data.expiresInSec === "number" ? data.expiresInSec : 600,
      );
      setStep("SCAN");
    } catch {
      const msg = "Network error while generating authenticator QR code.";
      setError(msg);
      showSnackbar(msg, "error");
    } finally {
      setLoadingSetup(false);
    }
  }

  function handleSkipOrCancel() {
    if (mandatory) return;
    if (step === "SCAN") {
      void fetch("/api/auth/authenticator/setup", { method: "DELETE" }).catch(
        () => {},
      );
    }
    resetLocalState();
    onSkipOrClose();
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (secondsLeft <= 0) {
      setError("QR setup expired. Please generate a new QR code.");
      return;
    }
    if (alreadyConnected) {
      if (reauthMode === "CODE" && currentCode.trim().length !== 6) {
        setError("Enter your current 6-digit authenticator code to replace your device.");
        return;
      }
      if (reauthMode === "PASSWORD" && !currentPassword) {
        setError("Enter your account password to replace your authenticator device.");
        return;
      }
    }
    setError(null);
    setVerifying(true);
    try {
      const payload: {
        code: string;
        currentCode?: string;
        currentPassword?: string;
      } = { code: code.trim() };
      if (alreadyConnected) {
        if (reauthMode === "CODE") payload.currentCode = currentCode.trim();
        else payload.currentPassword = currentPassword;
      }
      const res = await fetch("/api/auth/authenticator/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          data?.error || "That code did not match. Enter the newest 6-digit code from your authenticator app.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar("Authenticator app connected successfully.");
      resetLocalState();
      onConnected();
    } catch {
      const msg = "Network error while verifying authenticator code.";
      setError(msg);
      showSnackbar(msg, "error");
    } finally {
      setVerifying(false);
    }
  }

  async function handleCopyManualKey() {
    if (!manualKey) return;
    try {
      await navigator.clipboard.writeText(manualKey);
      setCopiedKey(true);
      showSnackbar("Setup key copied to clipboard.", "info");
    } catch {
      showSnackbar("Unable to copy setup key automatically.", "error");
    }
  }

  function formatCountdown(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  return (
    <div
      className="ui-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="authenticator-modal-title"
    >
      <div
        className={`max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border p-4 shadow-2xl sm:p-6 ${
          dark
            ? "border-slate-700 bg-slate-900 text-slate-100"
            : "border-slate-200 bg-white text-slate-900"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                dark
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                  : "border-blue-200 bg-blue-50 text-blue-700"
              }`}
            >
              <svg aria-hidden="true"
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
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
            </div>
            <div>
              <h2
                id="authenticator-modal-title"
                className={`font-display text-lg font-semibold ${
                  dark ? "text-white" : "text-brand"
                }`}
              >
                {title}
              </h2>
              <p
                className={`mt-0.5 text-xs ${
                  dark ? "text-slate-400" : "text-slate-600"
                }`}
              >
                {subtitle}
              </p>
            </div>
          </div>

          {!mandatory && (
            <button
              type="button"
              onClick={handleSkipOrCancel}
              aria-label="Close"
              className={`rounded-lg p-1 text-xs font-semibold ${
                dark
                  ? "text-slate-400 hover:bg-slate-800 hover:text-white"
                  : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              }`}
            >
              ✕
            </button>
          )}
        </div>

        {error && (
          <p role="alert"
            className={`mt-4 rounded-lg px-3 py-2 text-xs font-medium ${
              dark
                ? "bg-red-950/60 text-red-300"
                : "bg-red-50 text-red-700"
            }`}
          >
            {error}
          </p>
        )}

        {step === "CHOICE" ? (
          <div className="mt-5 space-y-4">
            <div
              className={`rounded-xl border p-4 text-xs leading-relaxed ${
                dark
                  ? "border-slate-800 bg-slate-950 text-slate-300"
                  : "border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              <p className="font-semibold">Supported Authenticator Apps</p>
              <p className="mt-1">
                Scan a temporary QR code using Google Authenticator, Microsoft
                Authenticator, Apple Passwords, or Authy. Your setup secret is
                encrypted and automatically removed once verified or expired.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={loadingSetup}
                onClick={handleStartScan}
                className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                  dark
                    ? "bg-brand text-white hover:bg-brand-hover"
                    : "bg-brand text-white hover:bg-brand-hover"
                }`}
              >
                {loadingSetup ? "Generating QR Code..." : "Scan QR Code"}
              </button>
              {!mandatory && (
                <button
                  type="button"
                  disabled={loadingSetup}
                  onClick={handleSkipOrCancel}
                  className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                    dark
                      ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {allowSkip ? "Skip for now" : "Cancel"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleVerify} className="mt-5 space-y-4">
            <div className="flex flex-col items-center">
              <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrDataUrl}
                  alt="Authenticator QR Code"
                  className="h-44 w-44"
                />
              </div>

              <div className="mt-2.5 flex items-center gap-3 text-xs">
                <span
                  className={`font-mono font-semibold ${
                    secondsLeft <= 60
                      ? "text-red-500"
                      : dark
                        ? "text-amber-300"
                        : "text-blue-700"
                  }`}
                >
                  {secondsLeft > 0
                    ? `Temporary QR expires in ${formatCountdown(secondsLeft)}`
                    : "QR code expired"}
                </span>
                <button
                  type="button"
                  disabled={loadingSetup}
                  onClick={handleStartScan}
                  className={`font-semibold underline disabled:opacity-50 ${
                    dark
                      ? "text-blue-400 hover:text-blue-300"
                      : "text-blue-700 hover:text-blue-900"
                  }`}
                >
                  {loadingSetup ? "Refreshing..." : "Regenerate QR"}
                </button>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowManualKey((v) => !v)}
                className={`text-xs font-semibold hover:underline ${
                  dark ? "text-slate-300" : "text-slate-600"
                }`}
              >
                {showManualKey
                  ? "Hide manual setup key"
                  : "Can't scan? Enter setup key manually"}
              </button>

              {showManualKey && manualKey && (
                <div
                  className={`mt-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                    dark
                      ? "border-slate-700 bg-slate-950 text-slate-200"
                      : "border-slate-200 bg-slate-50 text-slate-800"
                  }`}
                >
                  <code className="break-all font-mono text-xs tracking-wider">
                    {manualKey}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyManualKey}
                    className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold ${
                      dark
                        ? "bg-slate-800 text-amber-300 hover:bg-slate-700"
                        : "bg-white text-blue-700 border border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {copiedKey ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </div>

            {alreadyConnected && (
              <div
                className={`space-y-2.5 rounded-xl border p-3.5 ${
                  dark
                    ? "border-amber-500/30 bg-amber-500/10"
                    : "border-amber-200 bg-amber-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p
                    className={`text-xs font-semibold ${
                      dark ? "text-amber-300" : "text-amber-900"
                    }`}
                  >
                    Confirm identity to replace existing authenticator
                  </p>
                </div>
                <div className="flex gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setReauthMode("CODE")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                      reauthMode === "CODE"
                        ? dark
                          ? "bg-brand text-white"
                          : "bg-brand text-white"
                        : dark
                          ? "bg-slate-800 text-slate-300"
                          : "bg-white text-slate-700 border border-slate-300"
                    }`}
                  >
                    Current 6-digit code
                  </button>
                  <button
                    type="button"
                    onClick={() => setReauthMode("PASSWORD")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                      reauthMode === "PASSWORD"
                        ? dark
                          ? "bg-brand text-white"
                          : "bg-brand text-white"
                        : dark
                          ? "bg-slate-800 text-slate-300"
                          : "bg-white text-slate-700 border border-slate-300"
                    }`}
                  >
                    Account password
                  </button>
                </div>
                {reauthMode === "CODE" ? (
                  <input aria-label="Current 6-digit code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={6}
                    required
                    value={currentCode}
                    onChange={(e) =>
                      setCurrentCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="Current 6-digit code"
                    className={`w-full rounded-lg border px-3 py-2 text-center font-mono text-sm tracking-[0.25em] focus:outline-none ${
                      dark
                        ? "border-slate-700 bg-slate-950 text-white focus:border-amber-400"
                        : "border-slate-300 bg-white text-slate-900 focus:border-blue-600"
                    }`}
                  />
                ) : (
                  <input aria-label="Account password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter your account password"
                    className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                      dark
                        ? "border-slate-700 bg-slate-950 text-white focus:border-amber-400"
                        : "border-slate-300 bg-white text-slate-900 focus:border-blue-600"
                    }`}
                  />
                )}
              </div>
            )}

            <div>
              <label htmlFor="field-authenticatoronboardingmodal-485"
                className={`block text-xs font-semibold ${
                  dark ? "text-slate-300" : "text-slate-700"
                }`}
              >
                {alreadyConnected
                  ? "Enter 6-digit code from your NEW authenticator app"
                  : "Enter 6-digit code from your authenticator app"}
              </label>
              <input id="field-authenticatoronboardingmodal-485"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-center font-mono text-lg tracking-[0.35em] focus:outline-none ${
                  dark
                    ? "border-slate-700 bg-slate-950 text-white focus:border-blue-500"
                    : "border-slate-300 bg-white text-slate-900 focus:border-blue-600"
                }`}
              />
              <p className="mt-1 text-xs text-slate-600">Enter the 6-digit code.</p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="submit"
                disabled={
                  verifying ||
                  code.length !== 6 ||
                  secondsLeft <= 0 ||
                  (alreadyConnected &&
                    ((reauthMode === "CODE" && currentCode.length !== 6) ||
                      (reauthMode === "PASSWORD" && !currentPassword)))
                }
                className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                  dark
                    ? "bg-brand text-white hover:bg-brand-hover"
                    : "bg-brand text-white hover:bg-brand-hover"
                }`}
              >
                {verifying
                  ? "Verifying..."
                  : alreadyConnected
                    ? "Verify & Replace"
                    : "Verify & Connect"}
              </button>
              {!mandatory && (
                <button
                  type="button"
                  onClick={handleSkipOrCancel}
                  className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${
                    dark
                      ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {allowSkip ? "Skip for now" : "Cancel"}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
