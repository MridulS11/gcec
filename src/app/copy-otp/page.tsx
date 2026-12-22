"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { GcecLogo } from "@/components/GcecLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

function copyTextFallback(text: string): boolean {
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function CopyOtpCard() {
  const searchParams = useSearchParams();
  const rawCode = searchParams.get("code") || "";
  const cleanCode = rawCode.replace(/\D/g, "").slice(0, 6);
  const isValid = cleanCode.length === 6;

  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  const copyCode = useCallback(async (code: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
        setStatus("copied");
        return;
      }
    } catch {
      // Fall through to execCommand fallback
    }
    setStatus(copyTextFallback(code) ? "copied" : "failed");
  }, []);

  useEffect(() => {
    if (!isValid) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void copyCode(cleanCode);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cleanCode, copyCode, isValid]);

  return (
    <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1 bg-amber-500" />
      <div className="p-6 text-center sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-400">
          One-Time Verification Code
        </p>

        {isValid ? (
          <>
            <h1 className="font-display mt-2 text-2xl font-semibold text-[#0B1F3A] dark:text-slate-100">
              {status === "copied"
                ? "Copied to Clipboard"
                : "Copy Your Verification Code"}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Return to your A2A Portal tab and paste this code to continue.
            </p>

            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 dark:border-slate-700 dark:bg-slate-950">
              <div className="select-all font-mono text-4xl font-extrabold tracking-[0.35em] text-[#0B1F3A] pl-[0.35em] dark:text-amber-300">
                {cleanCode}
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                Valid for 5 minutes · Single-use security code
              </p>
            </div>

            <button
              type="button"
              onClick={() => void copyCode(cleanCode)}
              className={`mt-5 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                status === "copied"
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "bg-[#0B1F3A] text-white hover:bg-[#14325c] dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              }`}
            >
              {status === "copied" ? "Copied to Clipboard ✓" : "Copy OTP Code"}
            </button>

            {status === "failed" && (
              <p className="mt-2.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                Tap the code above to select it and press Copy.
              </p>
            )}
          </>
        ) : (
          <>
            <h1 className="font-display mt-2 text-xl font-semibold text-[#0B1F3A] dark:text-slate-100">
              Verification Code Unavailable
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              This link does not contain a valid 6-digit verification code.
            </p>
            <Link
              href="/login"
              className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#14325c]"
            >
              Go to Login
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function CopyOtpPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B1F3A]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="focus:outline-none">
            <GcecLogo />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="text-sm font-semibold text-slate-600 hover:text-[#0B1F3A] dark:text-slate-300 dark:hover:text-white"
            >
              Portal Login
            </Link>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <Suspense
          fallback={
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading verification code...
            </div>
          }
        >
          <CopyOtpCard />
        </Suspense>
      </main>
    </div>
  );
}
