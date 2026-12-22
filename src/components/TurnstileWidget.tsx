"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

type TurnstileWidgetId = string;

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: "light" | "dark" | "auto";
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => TurnstileWidgetId;
  reset: (widgetId: TurnstileWidgetId) => void;
  remove?: (widgetId: TurnstileWidgetId) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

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
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<TurnstileWidgetId | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  const mountWidget = useCallback(() => {
    if (
      !siteKey ||
      !containerRef.current ||
      widgetIdRef.current !== null ||
      !window.turnstile
    ) {
      return false;
    }

    try {
      containerRef.current.innerHTML = "";
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        action,
        theme: dark ? "dark" : "light",
        callback: (token: string) => {
          setStatus("ready");
          onTokenChangeRef.current(token);
        },
        "expired-callback": () => {
          onTokenChangeRef.current("");
        },
        "error-callback": () => {
          setStatus("error");
          onTokenChangeRef.current("");
        },
      });
      setStatus("ready");
      return true;
    } catch {
      setStatus("error");
      return false;
    }
  }, [siteKey, action, dark]);

  useEffect(() => {
    if (!siteKey) return;

    let attempts = 0;
    const maxAttempts = 75; // 15s total polling @ 200ms
    const tryMount = () => {
      if (widgetIdRef.current !== null) return true;
      return mountWidget();
    };

    const immediateTimer = setTimeout(() => {
      if (!tryMount()) {
        setStatus("loading");
      }
    }, 0);

    const interval = setInterval(() => {
      attempts += 1;
      if (tryMount()) {
        clearInterval(interval);
        return;
      }
      if (attempts >= maxAttempts) {
        clearInterval(interval);
        setStatus("error");
      }
    }, 200);

    return () => {
      clearTimeout(immediateTimer);
      clearInterval(interval);
      if (widgetIdRef.current !== null) {
        try {
          window.turnstile?.remove?.(widgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
      onTokenChangeRef.current("");
    };
  }, [siteKey, mountWidget, retryCount]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current !== null) {
      try {
        window.turnstile?.reset(widgetIdRef.current);
      } catch {
        // ignore reset errors
      }
      onTokenChangeRef.current("");
    }
  }, [resetKey]);

  if (!siteKey) return null;

  return (
    <div className="pt-1">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => {
          void mountWidget();
        }}
        onError={() => setStatus("error")}
      />
      <div
        className={`relative flex min-h-[68px] w-full flex-col items-start justify-center rounded-lg border px-2 py-1.5 ${
          error
            ? "border-red-500 bg-red-50/40 dark:border-red-500 dark:bg-red-950/20"
            : dark
              ? "border-slate-700/80 bg-slate-950/60"
              : "border-slate-200 bg-slate-50/70"
        }`}
      >
        {status === "loading" && (
          <p
            className={`px-1 text-[11px] font-medium ${
              dark ? "text-slate-400" : "text-slate-500"
            }`}
          >
            Loading human verification...
          </p>
        )}
        {status === "error" && (
          <div className="flex w-full items-center justify-between gap-2 px-1 text-[11px]">
            <span className="font-medium text-red-600 dark:text-red-400">
              Verification failed to load.
            </span>
            <button
              type="button"
              onClick={() => {
                widgetIdRef.current = null;
                setStatus("loading");
                setRetryCount((c) => c + 1);
              }}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Retry
            </button>
          </div>
        )}
        <div ref={containerRef} className="w-full overflow-x-auto" />
      </div>
      {error && (
        <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
