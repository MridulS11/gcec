"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type AuthMode = "LOGIN" | "SIGNUP";

export default function A2AAdminLoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("LOGIN");
  const [quickLoading, setQuickLoading] = useState(false);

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

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans">
      <header className="border-b border-slate-800 bg-slate-900">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <span className="text-sm font-bold uppercase tracking-wider text-slate-200">
            GCEC · A2A Internal Administration
          </span>
          <Link
            href="/"
            className="text-xs font-medium text-slate-400 hover:text-white"
          >
            Public Portal
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-lg border border-slate-800 bg-slate-900 p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
            Restricted Access
          </p>
          <h1 className="mt-1 text-xl font-bold text-white">
            {mode === "LOGIN" ? "A2A Admin Login" : "A2A Admin Sign Up"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            For authorized GCEC HQ, Mission, Zonal, and Department officials.
          </p>

          {/* Login / Sign Up Switcher */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-md bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setMode("LOGIN")}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors ${
                mode === "LOGIN"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => setMode("SIGNUP")}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors ${
                mode === "SIGNUP"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Sign Up
            </button>
          </div>

          <form
            onSubmit={(e) => e.preventDefault()}
            className="mt-6 space-y-4"
          >
            {mode === "SIGNUP" && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Enter your full name"
                    className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300">
                    Department / Office
                  </label>
                  <select className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none">
                    <option value="HQ_SCRUTINY">HQ Admissions &amp; Scrutiny</option>
                    <option value="SCHEME">Scholarship &amp; Scheme Division</option>
                    <option value="MISSION">Overseas Mission</option>
                    <option value="ZONAL">Zonal / Sub-Zonal Office</option>
                    <option value="GRIEVANCE">Grievance Redressal Cell</option>
                    <option value="ALUMNI">Alumni Relations</option>
                    <option value="CMS">CMS &amp; Editorial</option>
                    <option value="FINANCE">Finance &amp; Disbursement</option>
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
                placeholder="••••••••"
                className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              {mode === "LOGIN" ? "Login to A2A Admin" : "Sign Up for A2A Admin"}
            </button>
          </form>

          <div className="mt-5 border-t border-slate-800 pt-4 text-center text-sm text-slate-400">
            {mode === "LOGIN" ? (
              <>
                Need an A2A admin account?{" "}
                <button
                  type="button"
                  onClick={() => setMode("SIGNUP")}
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
                  onClick={() => setMode("LOGIN")}
                  className="font-semibold text-blue-400 hover:underline"
                >
                  Login
                </button>
              </>
            )}
          </div>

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
