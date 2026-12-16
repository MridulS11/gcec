"use client";

import Link from "next/link";

export default function A2AAdminLoginPage() {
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
            A2A Admin Portal Login
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            For authorized GCEC HQ, Mission, Zonal, and Department officials.
          </p>

          <form
            onSubmit={(e) => e.preventDefault()}
            className="mt-6 space-y-4"
          >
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
              Sign In to A2A Admin
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
