"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface TurnstileWidgetProps {
  siteKey: string;
  action?: string;
  dark?: boolean;
  resetKey?: number;
  error?: string | null;
  onTokenChange: (token: string) => void;
}

export function TurnstileWidget({
  siteKey,
  action = "login",
  dark = false,
  resetKey = 0,
  error,
  onTokenChange,
}: TurnstileWidgetProps) {
  const [challengeToken, setChallengeToken] = useState("");
  const [svgDataUri, setSvgDataUri] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  const loadChallenge = useCallback(async () => {
    setLoading(true);
    setVerified(false);
    setAnswer("");
    onTokenChangeRef.current("");
    try {
      const params = new URLSearchParams({
        action,
        dark: dark ? "1" : "0",
      });
      const res = await fetch(`/api/auth/captcha?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        challengeToken?: string;
        svgDataUri?: string;
        error?: string;
      } | null;
      if (res.ok && data?.challengeToken && data?.svgDataUri) {
        setChallengeToken(data.challengeToken);
        setSvgDataUri(data.svgDataUri);
      } else {
        setLocalError(
          data?.error || "Unable to load verification challenge. Please retry.",
        );
      }
    } catch {
      setLocalError("Network error while loading verification challenge.");
    } finally {
      setLoading(false);
    }
  }, [action, dark]);

  useEffect(() => {
    if (!siteKey) return;
    let active = true;
    const t = setTimeout(() => {
      if (active) {
        setLocalError(null);
        void loadChallenge();
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [siteKey, resetKey, loadChallenge]);

  async function handleVerify() {
    const cleaned = answer.trim().toUpperCase();
    if (cleaned.length < 4) {
      setLocalError("Please enter the 6-character code shown above.");
      return;
    }
    setLocalError(null);
    setVerifying(true);
    try {
      const res = await fetch("/api/auth/captcha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeToken,
          answer: cleaned,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        verifiedToken?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.verifiedToken) {
        setLocalError(
          data?.error || "Incorrect verification code. Please try again.",
        );
        void loadChallenge();
        return;
      }

      setVerified(true);
      setLocalError(null);
      onTokenChangeRef.current(data.verifiedToken);
    } catch {
      setLocalError("Network error while verifying. Please try again.");
    } finally {
      setVerifying(false);
    }
  }

  if (!siteKey) return null;

  const displayError = localError || error || null;

  return (
    <div className="pt-1">
      <div
        className={`rounded-xl border p-3 transition-colors ${
          displayError
            ? "border-red-500 bg-red-50/40 dark:border-red-500/80 dark:bg-red-950/20"
            : verified
              ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-700/70 dark:bg-emerald-950/25"
              : dark
                ? "border-slate-700 bg-slate-950/70"
                : "border-slate-200 bg-slate-50/80"
        }`}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 pb-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-md ${
                verified
                  ? "bg-emerald-600 text-white"
                  : dark
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-[#0B1F3A] text-amber-300"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="h-3.5 w-3.5"
              >
                {verified ? (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 13l4 4L19 7"
                  />
                ) : (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z"
                  />
                )}
              </svg>
            </span>
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                dark ? "text-slate-200" : "text-[#0B1F3A]"
              }`}
            >
              Human Verification
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                verified
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
                  : dark
                    ? "bg-slate-800 text-slate-400"
                    : "bg-white text-slate-500 border border-slate-200"
              }`}
            >
              {verified ? "Verified" : "GCEC Security"}
            </span>
            <button
              type="button"
              disabled={loading || verifying}
              onClick={() => {
                setLocalError(null);
                void loadChallenge();
              }}
              aria-label="Refresh verification code"
              title="Refresh code"
              className={`rounded-md border p-1 transition-colors disabled:opacity-50 ${
                dark
                  ? "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
            </button>
          </div>
        </div>

        {verified ? (
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            Verification complete. You may proceed to submit.
          </p>
        ) : (
          <div className="space-y-2.5">
            {/* SVG Challenge Image */}
            <div
              className={`flex h-[54px] w-full items-center justify-center overflow-hidden rounded-lg border select-none ${
                dark
                  ? "border-slate-700 bg-[#0b1629]"
                  : "border-slate-200 bg-white"
              }`}
            >
              {loading || !svgDataUri ? (
                <span
                  className={`text-[11px] font-medium ${
                    dark ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  Generating security code...
                </span>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={svgDataUri}
                  alt="Custom verification code"
                  draggable={false}
                  className="h-[54px] w-[196px] select-none object-contain"
                />
              )}
            </div>

            {/* Answer Input + Verify Button */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={answer}
                maxLength={6}
                autoComplete="off"
                spellCheck={false}
                disabled={loading || verifying}
                onChange={(e) => {
                  setAnswer(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
                  if (localError) setLocalError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleVerify();
                  }
                }}
                placeholder="Enter 6-char code"
                className={`min-w-0 flex-1 rounded-lg border px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-[0.22em] focus:outline-none disabled:opacity-50 ${
                  displayError
                    ? "border-red-500 ring-1 ring-red-500/30"
                    : dark
                      ? "border-slate-700 bg-slate-900 text-white placeholder:text-slate-500 focus:border-amber-400"
                      : "border-slate-300 bg-white text-[#0B1F3A] placeholder:text-slate-400 focus:border-[#0B1F3A]"
                }`}
              />
              <button
                type="button"
                disabled={loading || verifying || answer.trim().length < 4}
                onClick={() => void handleVerify()}
                className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                  dark
                    ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                    : "bg-[#0B1F3A] text-white hover:bg-[#14325c]"
                }`}
              >
                {verifying ? "..." : "Verify"}
              </button>
            </div>
          </div>
        )}
      </div>

      {displayError && (
        <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
          {displayError}
        </p>
      )}
    </div>
  );
}
