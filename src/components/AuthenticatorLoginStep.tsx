"use client";

import { useState } from "react";
import { showSnackbar } from "@/lib/snackbar";

interface AuthenticatorLoginStepProps {
  email?: string;
  dark?: boolean;
  onBack: () => void;
}

export function AuthenticatorLoginStep({
  email,
  dark = false,
  onBack,
}: AuthenticatorLoginStepProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/authenticator/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          data?.error || "That code did not match. Enter the newest 6-digit code from your authenticator app.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar("Authenticator verified. Logging you in...");
      window.location.replace(data.redirectTo);
    } catch {
      const msg = "Network error while verifying authenticator code.";
      setError(msg);
      showSnackbar(msg, "error");
    } finally {
      setSubmitting(false);
    }
  }

  function handleBack() {
    void fetch("/api/auth/authenticator/login-verify", {
      method: "DELETE",
    }).catch(() => {});
    onBack();
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4">
      <div
        className={`rounded-md border p-3 text-xs ${
          dark
            ? "border-slate-700 bg-slate-950 text-slate-300"
            : "border-blue-100 bg-blue-50 text-slate-700"
        }`}
      >
        <p className="font-semibold">Authenticator Verification Required</p>
        <p className="mt-1">
          Open your authenticator app{email ? ` for ` : ""}
          {email && <strong>{email}</strong>} and enter the current 6-digit
          code to finish logging in.
        </p>
      </div>

      {error && (
        <p role="alert"
          className={`rounded-md px-3 py-2 text-xs font-medium ${
            dark
              ? "bg-red-950/60 text-red-300"
              : "bg-red-50 text-red-700"
          }`}
        >
          {error}
        </p>
      )}

      <div>
        <label htmlFor="field-authenticatorloginstep-87"
          className={`block text-sm font-medium ${
            dark ? "text-slate-300" : "text-slate-700"
          }`}
        >
          6-Digit Authenticator Code
        </label>
        <input id="field-authenticatorloginstep-87"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          placeholder="000000"
          className={`mt-1 w-full rounded-md border px-3 py-2.5 text-center font-mono text-lg tracking-[0.35em] focus:outline-none ${
            dark
              ? "border-slate-700 bg-slate-950 text-white focus:border-blue-500"
              : "border-slate-300 bg-white text-slate-900 focus:border-blue-600"
          }`}
        />
        <p className="mt-1 text-xs text-slate-600">Enter the 6-digit code.</p>
      </div>

      <button
        type="submit"
        disabled={submitting || code.length !== 6}
        className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
          dark
            ? "bg-amber-500 font-bold text-slate-950 hover:bg-brand-hover"
            : "bg-brand text-white hover:bg-brand-hover"
        }`}
      >
        {submitting ? "Verifying Code..." : "Verify & Login"}
      </button>

      <div className="pt-1 text-center text-xs">
        <button
          type="button"
          onClick={handleBack}
          className={
            dark
              ? "text-slate-400 hover:text-white"
              : "text-slate-600 hover:text-slate-900"
          }
        >
          ← Back to Login
        </button>
      </div>
    </form>
  );
}
