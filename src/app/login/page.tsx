"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { OtpVerificationStep } from "@/components/OtpVerificationStep";
import { GcecLogo } from "@/components/GcecLogo";

type PortalRole = "STUDENT" | "INSTITUTE";
type InstituteJoinType = "ONBOARD_INSTITUTE" | "ONBOARD_MEMBER";
type AuthMode = "LOGIN" | "SIGNUP";

interface ValidatedInstitute {
  id: number;
  instituteCode: string;
  name: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [role, setRole] = useState<PortalRole>("STUDENT");
  const [instituteType, setInstituteType] =
    useState<InstituteJoinType>("ONBOARD_INSTITUTE");
  const [mode, setMode] = useState<AuthMode>("LOGIN");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [quickLoading, setQuickLoading] = useState<string | null>(null);

  // Searchable Validated Institutes for Onboard Member
  const [validatedInstitutes, setValidatedInstitutes] = useState<
    ValidatedInstitute[]
  >([]);
  const [instSearch, setInstSearch] = useState("");
  const [selectedInstituteCode, setSelectedInstituteCode] = useState("");

  const [otpState, setOtpState] = useState<{
    cooldownSec: number;
    triesUsed: number;
    maxTries: number;
  } | null>(null);

  useEffect(() => {
    if (role !== "INSTITUTE" || instituteType !== "ONBOARD_MEMBER") return;
    let active = true;
    fetch("/api/institutes/validated")
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data.institutes)) {
          setValidatedInstitutes(data.institutes);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [role, instituteType]);

  const filteredInstitutes = useMemo(() => {
    const q = instSearch.trim().toLowerCase();
    if (!q) return validatedInstitutes;
    return validatedInstitutes.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.instituteCode.toLowerCase().includes(q),
    );
  }, [instSearch, validatedInstitutes]);

  async function handleQuickLogin(preset: "STUDENT" | "VICE_CHANCELLOR") {
    setQuickLoading(preset);
    try {
      const res = await fetch("/api/auth/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset }),
      });
      const data = await res.json();
      if (res.ok && data.redirectTo) {
        router.push(data.redirectTo);
        router.refresh();
      }
    } finally {
      setQuickLoading(null);
    }
  }

  async function handleSubmitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (mode === "SIGNUP" && password !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }

    if (
      mode === "SIGNUP" &&
      role === "INSTITUTE" &&
      instituteType === "ONBOARD_MEMBER" &&
      !selectedInstituteCode
    ) {
      setFormError("Please search and select a validated institute.");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          purpose: mode,
          portal: role,
          name: mode === "SIGNUP" ? fullName : undefined,
          department:
            mode === "SIGNUP" &&
            role === "INSTITUTE" &&
            instituteType === "ONBOARD_MEMBER"
              ? `MEMBER:${selectedInstituteCode}`
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Failed to send OTP.");
        return;
      }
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
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="focus:outline-none">
            <GcecLogo />
          </Link>
          <Link
            href="/"
            className="text-sm font-semibold text-slate-600 hover:text-[#0B1F3A]"
          >
            ← Back to Home
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
            Official Applicant &amp; Partner Access
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[#0B1F3A]">
            {mode === "LOGIN" ? "Login to A2A Portal" : "Sign Up for A2A Portal"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Select your portal type to continue.
          </p>

          {/* Role Selector: Student vs Institute Management */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              disabled={otpState !== null}
              onClick={() => {
                setFormError(null);
                setRole("STUDENT");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                role === "STUDENT"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Student
            </button>
            <button
              type="button"
              disabled={otpState !== null}
              onClick={() => {
                setFormError(null);
                setRole("INSTITUTE");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                role === "INSTITUTE"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Institute Management
            </button>
          </div>

          {otpState ? (
            <OtpVerificationStep
              email={email}
              purpose={mode}
              portal={role}
              name={mode === "SIGNUP" ? fullName : undefined}
              department={
                mode === "SIGNUP" &&
                role === "INSTITUTE" &&
                instituteType === "ONBOARD_MEMBER"
                  ? `MEMBER:${selectedInstituteCode}`
                  : undefined
              }
              initialCooldownSec={otpState.cooldownSec}
              initialTriesUsed={otpState.triesUsed}
              maxTries={otpState.maxTries}
              onBack={() => setOtpState(null)}
            />
          ) : (
            <form onSubmit={handleSubmitCredentials} className="mt-6 space-y-4">
              {formError && (
                <p className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {formError}
                </p>
              )}

              {/* Institute: Onboard Institute vs Onboard Member (Sign Up only) */}
              {mode === "SIGNUP" && role === "INSTITUTE" && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Institute Account Type
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold ${
                        instituteType === "ONBOARD_INSTITUTE"
                          ? "border-blue-600 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <input
                        type="radio"
                        name="instituteType"
                        checked={instituteType === "ONBOARD_INSTITUTE"}
                        onChange={() => setInstituteType("ONBOARD_INSTITUTE")}
                        className="accent-blue-700"
                      />
                      Onboard Institute
                    </label>
                    <label
                      className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold ${
                        instituteType === "ONBOARD_MEMBER"
                          ? "border-blue-600 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <input
                        type="radio"
                        name="instituteType"
                        checked={instituteType === "ONBOARD_MEMBER"}
                        onChange={() => setInstituteType("ONBOARD_MEMBER")}
                        className="accent-blue-700"
                      />
                      Onboard Member
                    </label>
                  </div>

                  {/* Searchable List of Validated Institutes for Onboard Member */}
                  {instituteType === "ONBOARD_MEMBER" && (
                    <div className="space-y-2 pt-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Select Validated Institute
                      </label>
                      <input
                        type="search"
                        value={instSearch}
                        onChange={(e) => setInstSearch(e.target.value)}
                        placeholder="Search by institute name or ID (e.g. PC-USCASA-26)"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                      />
                      <div className="max-h-36 overflow-y-auto rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
                        {filteredInstitutes.length === 0 ? (
                          <p className="px-3 py-2 text-xs text-slate-400">
                            No validated institutes match your search.
                          </p>
                        ) : (
                          filteredInstitutes.map((inst) => (
                            <button
                              key={inst.id}
                              type="button"
                              onClick={() =>
                                setSelectedInstituteCode(inst.instituteCode)
                              }
                              className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                                selectedInstituteCode === inst.instituteCode
                                  ? "bg-blue-50 font-bold text-blue-800"
                                  : "text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <span>{inst.name}</span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {inst.instituteCode}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                      {selectedInstituteCode && (
                        <p className="text-[11px] font-semibold text-emerald-700">
                          Selected: {selectedInstituteCode}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {mode === "SIGNUP" && (
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {role === "STUDENT" ? "Full Name" : "Official Name"}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={
                      role === "STUDENT"
                        ? "Enter your full name"
                        : "e.g. Dr. Jane Doe"
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {role === "STUDENT" ? "Email Address" : "Institutional Email"}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    role === "STUDENT"
                      ? "student@example.com"
                      : "registrar@institute.edu"
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              {mode === "SIGNUP" && (
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={sendingOtp}
                className="w-full rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#14325c] disabled:opacity-50 transition-colors"
              >
                {sendingOtp
                  ? "Sending OTP..."
                  : mode === "LOGIN"
                    ? `Login as ${role === "STUDENT" ? "Student" : "Institute"}`
                    : `Sign Up as ${role === "STUDENT" ? "Student" : "Institute"}`}
              </button>
            </form>
          )}

          {!otpState && (
            <div className="mt-5 border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
              {mode === "LOGIN" ? (
                <>
                  Don&apos;t have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setMode("SIGNUP");
                    }}
                    className="font-semibold text-blue-700 hover:underline"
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
                      setMode("LOGIN");
                    }}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Login
                  </button>
                </>
              )}
            </div>
          )}

          <div className="mt-5 border-t border-slate-200 pt-4">
            <p className="text-center text-xs font-semibold uppercase tracking-wider text-slate-400">
              Quick Demo Login
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={quickLoading !== null}
                onClick={() => handleQuickLogin("STUDENT")}
                className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {quickLoading === "STUDENT" ? "Signing in..." : "Student"}
              </button>
              <button
                type="button"
                disabled={quickLoading !== null}
                onClick={() => handleQuickLogin("VICE_CHANCELLOR")}
                className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {quickLoading === "VICE_CHANCELLOR"
                  ? "Signing in..."
                  : "Vice-Chancellor"}
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
