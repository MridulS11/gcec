"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type PortalRole = "STUDENT" | "INSTITUTE";
type AuthMode = "LOGIN" | "SIGNUP";

export default function LoginPage() {
  const router = useRouter();
  const [role, setRole] = useState<PortalRole>("STUDENT");
  const [mode, setMode] = useState<AuthMode>("LOGIN");
  const [quickLoading, setQuickLoading] = useState<string | null>(null);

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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="text-lg font-bold text-slate-900">
            GCEC · A2A Portal
          </Link>
          <Link
            href="/"
            className="text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            ← Back to Home
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <h1 className="text-xl font-bold text-slate-900">
            {mode === "LOGIN" ? "Login to A2A Portal" : "Sign Up for A2A Portal"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Select your portal type to continue.
          </p>

          {/* Role Selector: Student vs Institute Management */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setRole("STUDENT")}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors ${
                role === "STUDENT"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Student
            </button>
            <button
              type="button"
              onClick={() => setRole("INSTITUTE")}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors ${
                role === "INSTITUTE"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Institute Management
            </button>
          </div>

          <form
            onSubmit={(e) => e.preventDefault()}
            className="mt-6 space-y-4"
          >
            {mode === "SIGNUP" && (
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {role === "STUDENT" ? "Full Name" : "Official Name"}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    role === "STUDENT" ? "Enter your full name" : "e.g. Dr. Jane Doe"
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}

            {mode === "SIGNUP" && role === "INSTITUTE" && (
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Department
                </label>
                <select className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none">
                  <option value="ADMIN_VC">Vice-Chancellor / Registrar Office</option>
                  <option value="ADMISSIONS">Admissions &amp; Scrutiny</option>
                  <option value="AI_CS">Computer Science &amp; AI</option>
                  <option value="ENGINEERING">Engineering &amp; Technology</option>
                  <option value="ISA">International Student Office (ISA)</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700">
                {role === "STUDENT" ? "Email Address" : "Institutional Email"}
              </label>
              <input
                type="email"
                required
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
                placeholder="••••••••"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
            >
              {mode === "LOGIN"
                ? `Login as ${role === "STUDENT" ? "Student" : "Institute"}`
                : `Sign Up as ${role === "STUDENT" ? "Student" : "Institute"}`}
            </button>
          </form>

          <div className="mt-5 border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
            {mode === "LOGIN" ? (
              <>
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => setMode("SIGNUP")}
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
                  onClick={() => setMode("LOGIN")}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Login
                </button>
              </>
            )}
          </div>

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
