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

function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: "light" | "dark" | "auto";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function ensureTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Window unavailable"));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    const onLoad = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error("Cloudflare Turnstile failed to initialize."));
    };
    const onError = () =>
      reject(new Error("Unable to load Cloudflare Turnstile."));

    if (existing) {
      existing.addEventListener("load", onLoad, { once: true });
      existing.addEventListener("error", onError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
    document.head.appendChild(script);
  });
}

async function solvePowChallenge(
  nonce: string,
  difficulty: number,
  isCancelled: () => boolean,
): Promise<string | null> {
  const prefix = "0".repeat(Math.max(1, Math.min(difficulty, 5)));
  const encoder = new TextEncoder();

  for (let i = 0; i < 1_000_000; i++) {
    if (isCancelled()) return null;
    const candidate = String(i);
    const data = encoder.encode(`${nonce}:${candidate}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    if (bufferToHex(digest).startsWith(prefix)) {
      return candidate;
    }
    if (i > 0 && i % 200 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return null;
}

export function TurnstileWidget({
  siteKey,
  action = "login",
  dark = false,
  resetKey = 0,
  error,
  onTokenChange,
}: TurnstileWidgetProps) {
  const [status, setStatus] = useState<"verifying" | "verified" | "error">(
    "verifying",
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const isCloudflareTurnstile =
    Boolean(siteKey) && siteKey !== "gcec-custom-captcha";
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  const runVerification = useCallback(
    async (isCancelled: () => boolean) => {
      const startedAt = Date.now();
      setStatus("verifying");
      setLocalError(null);
      onTokenChangeRef.current("");

      try {
        const res = await fetch(
          `/api/auth/captcha?action=${encodeURIComponent(action)}`,
          { cache: "no-store" },
        );
        const challenge = (await res.json().catch(() => null)) as {
          challengeToken?: string;
          nonce?: string;
          difficulty?: number;
          error?: string;
        } | null;

        if (isCancelled()) return;
        if (
          !res.ok ||
          !challenge?.challengeToken ||
          !challenge?.nonce ||
          typeof challenge.difficulty !== "number"
        ) {
          throw new Error(
            challenge?.error || "Unable to start verification check.",
          );
        }

        const solution = await solvePowChallenge(
          challenge.nonce,
          challenge.difficulty,
          isCancelled,
        );
        if (isCancelled()) return;
        if (!solution) {
          throw new Error("Verification timed out. Please retry.");
        }

        const verifyRes = await fetch("/api/auth/captcha", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            challengeToken: challenge.challengeToken,
            solution,
          }),
        });
        const verifyData = (await verifyRes.json().catch(() => null)) as {
          ok?: boolean;
          verifiedToken?: string;
          error?: string;
        } | null;

        if (isCancelled()) return;
        if (!verifyRes.ok || !verifyData?.verifiedToken) {
          throw new Error(verifyData?.error || "Verification failed.");
        }

        // Keep the checking animation brief and intentional (~650ms min)
        const elapsed = Date.now() - startedAt;
        if (elapsed < 650) {
          await new Promise((r) => setTimeout(r, 650 - elapsed));
        }
        if (isCancelled()) return;

        setStatus("verified");
        setLocalError(null);
        onTokenChangeRef.current(verifyData.verifiedToken);
      } catch (err) {
        if (isCancelled()) return;
        const msg =
          err instanceof Error ? err.message : "Human verification failed.";
        setStatus("error");
        setLocalError(msg);
        onTokenChangeRef.current("");
      }
    },
    [action],
  );

  useEffect(() => {
    if (!siteKey || isCloudflareTurnstile) return;
    let cancelled = false;
    const t = setTimeout(() => {
      if (!cancelled) {
        void runVerification(() => cancelled);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [siteKey, isCloudflareTurnstile, resetKey, retryCount, runVerification]);

  useEffect(() => {
    if (!siteKey || !isCloudflareTurnstile) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setStatus("verifying");
      setLocalError(null);
      onTokenChangeRef.current("");

      ensureTurnstileScript()
        .then((turnstile) => {
          if (cancelled || !turnstileContainerRef.current) return;
          if (turnstileWidgetIdRef.current) {
            try {
              turnstile.remove(turnstileWidgetIdRef.current);
            } catch {
              // ignore cleanup errors
            }
            turnstileWidgetIdRef.current = null;
          }
          turnstileWidgetIdRef.current = turnstile.render(
            turnstileContainerRef.current,
            {
              sitekey: siteKey,
              action,
              theme: dark ? "dark" : "light",
              callback: (token: string) => {
                if (cancelled) return;
                setStatus("verified");
                setLocalError(null);
                onTokenChangeRef.current(token);
              },
              "expired-callback": () => {
                if (cancelled) return;
                setStatus("error");
                setLocalError("Verification expired. Please retry.");
                onTokenChangeRef.current("");
              },
              "error-callback": () => {
                if (cancelled) return;
                setStatus("error");
                setLocalError("Human verification failed. Please retry.");
                onTokenChangeRef.current("");
              },
            },
          );
        })
        .catch((err) => {
          if (cancelled) return;
          setStatus("error");
          setLocalError(
            err instanceof Error
              ? err.message
              : "Unable to load Cloudflare Turnstile.",
          );
          onTokenChangeRef.current("");
        });
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [siteKey, isCloudflareTurnstile, action, dark]);

  useEffect(() => {
    if (!isCloudflareTurnstile || resetKey <= 0) return;
    if (!turnstileWidgetIdRef.current || !window.turnstile) return;
    try {
      window.turnstile.reset(turnstileWidgetIdRef.current);
    } catch {
      // ignore reset errors
    }
    onTokenChangeRef.current("");
  }, [isCloudflareTurnstile, resetKey]);

  if (!siteKey) return null;

  const displayError = localError || error || null;

  if (isCloudflareTurnstile) {
    return (
      <div className="pt-1">
        <div ref={turnstileContainerRef} className="min-h-[65px]" />
        {displayError && (
          <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
            {displayError}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="pt-1">
      <div
        className={`relative overflow-hidden rounded-xl border px-3.5 py-2.5 transition-all duration-300 ${
          status === "error"
            ? "border-red-500 bg-red-50/50 dark:border-red-500/80 dark:bg-red-950/25"
            : status === "verified"
              ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-700/70 dark:bg-emerald-950/30"
              : dark
                ? "border-slate-700 bg-slate-950/70"
                : "border-slate-200 bg-slate-50/90"
        }`}
      >
        {/* Subtle scanning shimmer while verifying */}
        {status === "verifying" && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className={`animate-captcha-shimmer h-full w-1/2 bg-gradient-to-r from-transparent ${
                dark ? "via-amber-400/10" : "via-amber-400/15"
              } to-transparent`}
            />
          </div>
        )}

        <div className="relative flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {/* Status Icon */}
            {status === "verifying" ? (
              <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
                <span
                  className={`absolute inset-0 animate-spin rounded-full border-2 border-transparent ${
                    dark
                      ? "border-t-amber-400 border-r-amber-400/40"
                      : "border-t-brand border-r-amber-500/70"
                  }`}
                />
                <svg aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className={`h-4 w-4 ${
                    dark ? "text-amber-300" : "text-brand"
                  }`}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z"
                  />
                </svg>
              </span>
            ) : status === "verified" ? (
              <span className="animate-captcha-pop flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
                <svg aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  className="h-4.5 w-4.5"
                >
                  <path
                    className="animate-captcha-draw"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </span>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <svg aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  className="h-4 w-4"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                  />
                </svg>
              </span>
            )}

            {/* Status Text */}
            <div className="min-w-0">
              {status === "verifying" ? (
                <>
                  <p
                    className={`truncate text-xs font-bold ${
                      dark ? "text-slate-100" : "text-brand"
                    }`}
                  >
                    Checking you&apos;re human...
                  </p>
                  <p
                    className={`text-xs font-medium ${
                      dark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    Automatic GCEC security check
                  </p>
                </>
              ) : status === "verified" ? (
                <>
                  <p className="animate-captcha-pop truncate text-xs font-extrabold tracking-tight text-emerald-800 dark:text-emerald-300">
                    Geez, You Not A Robot
                  </p>
                  <p className="text-xs font-medium text-emerald-700/80 dark:text-emerald-400/80">
                    Verified automatically
                  </p>
                </>
              ) : (
                <>
                  <p className="truncate text-xs font-bold text-red-700 dark:text-red-300">
                    Verification failed
                  </p>
                  <p role="alert" className="truncate text-xs text-red-600/90 dark:text-red-400">
                    {displayError || "Please retry"}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Right Badge / Retry */}
          {status === "error" ? (
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="shrink-0 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
            >
              Retry
            </button>
          ) : (
            <span
              className={`shrink-0 rounded-sm px-2 py-0.5 text-xs font-bold ${
                status === "verified"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
                  : dark
                    ? "bg-slate-800 text-slate-400"
                    : "border border-slate-200 bg-white text-slate-500"
              }`}
            >
              GCEC Shield
            </span>
          )}
        </div>
      </div>

      {status !== "error" && error && (
        <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
