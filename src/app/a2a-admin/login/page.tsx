"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { OtpVerificationStep } from "@/components/OtpVerificationStep";
import { GcecLogo } from "@/components/GcecLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { showSnackbar } from "@/lib/snackbar";

type AuthMode = "LOGIN" | "SIGNUP";

export default function A2AAdminLoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("LOGIN");
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("HQ_SCRUTINY");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [quickLoading, setQuickLoading] = useState(false);

  const [otpState, setOtpState] = useState<{
    cooldownSec: number;
    triesUsed: number;
    maxTries: number;
  } | null>(null);

  async function handleQuickLogin() {
    setQuickLoading(true);
    try {
      const res = await fetch("/api/auth/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: "SUPER_ADMIN" }),
      });
      const data = await res.json();
      if (res.ok && data.redirectTo) {
        router.push(data.redirectTo);
        router.refresh();
      }
    } finally {
      setQuickLoading(false);
    }
  }

  async function handleSubmitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (mode === "SIGNUP" && password !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          purpose: mode,
          portal: "A2A",
          name: mode === "SIGNUP" ? fullName : undefined,
          department: mode === "SIGNUP" ? department : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to send OTP.";
        setFormError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar(`Verification code sent to ${email}.`, "info");
      setOtpState({
        cooldownSec: data.cooldownSec,
        triesUsed: data.triesUsed,
        maxTries: data.maxTries,
      });
    } finally {
      setSendingOtp(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans">
      <header className="border-b border-slate-800 bg-[#0B1F3A]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="focus:outline-none">
            <GcecLogo variant="dark" />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/"
              className="text-xs font-semibold text-slate-300 hover:text-white"
            >
              ← Public Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-lg sm:p-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-400">
            Restricted Diplomatic &amp; HQ Access
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-white">
            {mode === "LOGIN" ? "A2A Admin Login" : "A2A Admin Sign Up"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            For authorized GCEC HQ, Mission, Zonal, and Department officials.
          </p>

          {/* Login / Sign Up Switcher */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-md bg-slate-950 p-1">
            <button
              type="button"
              disabled={otpState !== null}
              onClick={() => {
                setFormError(null);
                setPassword("");
                setConfirmPassword("");
                setMode("LOGIN");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                mode === "LOGIN"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              disabled={otpState !== null}
              onClick={() => {
                setFormError(null);
                setPassword("");
                setConfirmPassword("");
                setMode("SIGNUP");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                mode === "SIGNUP"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Sign Up
            </button>
          </div>

          {otpState ? (
            <OtpVerificationStep
              email={email}
              purpose={mode}
              portal="A2A"
              name={mode === "SIGNUP" ? fullName : undefined}
              department={mode === "SIGNUP" ? department : undefined}
              initialCooldownSec={otpState.cooldownSec}
              initialTriesUsed={otpState.triesUsed}
              maxTries={otpState.maxTries}
              dark
              onBack={() => setOtpState(null)}
              onVerified={() => {
                setOtpState(null);
                setPassword("");
                setConfirmPassword("");
              }}
            />
          ) : (
            <form onSubmit={handleSubmitCredentials} className="mt-6 space-y-4">
              {formError && (
                <p className="rounded-md bg-red-950/60 px-3 py-2 text-xs font-medium text-red-300">
                  {formError}
                </p>
              )}

              {mode === "SIGNUP" && (
                <>
                  <p className="rounded-md border border-amber-500/30 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
                    Invite-only: Your official email must already have an A2A
                    staff invitation before you can sign up.
                  </p>
                  <div>
                    <label className="block text-sm font-medium text-slate-300">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-300">
                      Department / Office
                    </label>
                    <select
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                    >
                      <option value="HQ_SCRUTINY">
                        HQ Admissions &amp; Scrutiny
                      </option>
                      <option value="SCHEME">
                        Scholarship &amp; Scheme Division
                      </option>
                      <option value="MISSION">Overseas Mission</option>
                      <option value="ZONAL">Zonal / Sub-Zonal Office</option>
                      <option value="GRIEVANCE">
                        Grievance Redressal Cell
                      </option>
                      <option value="ALUMNI">Alumni Relations</option>
                      <option value="CMS">CMS &amp; Editorial</option>
                      <option value="FINANCE">
                        Finance &amp; Disbursement
                      </option>
                    </select>
                  </div>
                </>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Official Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="officer@gcec.gov.in"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {mode === "SIGNUP" && (
                <div>
                  <label className="block text-sm font-medium text-slate-300">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={sendingOtp}
                className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors"
              >
                {sendingOtp
                  ? "Sending OTP..."
                  : mode === "LOGIN"
                    ? "Login to A2A Admin"
                    : "Sign Up for A2A Admin"}
              </button>
            </form>
          )}

          {!otpState && (
            <div className="mt-5 border-t border-slate-800 pt-4 text-center text-sm text-slate-400">
              {mode === "LOGIN" ? (
                <>
                  Need an A2A admin account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setPassword("");
                      setConfirmPassword("");
                      setMode("SIGNUP");
                    }}
                    className="font-semibold text-blue-400 hover:underline"
                  >
                    Sign Up
                  </button>
                </>
              ) : (
                <>
                  Already registered?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setPassword("");
                      setConfirmPassword("");
                      setMode("LOGIN");
                    }}
                    className="font-semibold text-blue-400 hover:underline"
                  >
                    Login
                  </button>
                </>
              )}
            </div>
          )}

          <div className="mt-5 border-t border-slate-800 pt-4">
            <p className="text-center text-xs font-semibold uppercase tracking-wider text-slate-500">
              Quick Demo Login
            </p>
            <button
              type="button"
              disabled={quickLoading}
              onClick={handleQuickLogin}
              className="mt-2.5 w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              {quickLoading ? "Signing in..." : "Super-Admin (A2A Portal)"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
