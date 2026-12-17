"use client";

import Link from "next/link";
import { useState } from "react";
import { GcecLogo } from "./GcecLogo";
import { ThemeToggle } from "./ThemeToggle";

type OpenMenu = "PARTNERS" | "GRIEVANCES" | null;

export function SiteHeader() {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md">
      {/* Official Diplomatic Top Strip */}
      <div className="border-b border-slate-800 bg-[#0B1F3A] text-slate-200">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-1.5 text-[11px]">
          <div className="flex items-center gap-2 font-medium">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
            <span>
              Ministry of External Affairs · Official Foreign-Student Scholarship Gateway
            </span>
          </div>
          <div className="hidden items-center gap-4 text-slate-300 sm:flex">
            <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              2026–27 Intake Open
            </span>
            <span className="text-slate-600">|</span>
            <span>GIGW &amp; DPDP Compliant</span>
          </div>
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div className="border-b border-slate-200/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="focus:outline-none">
            <GcecLogo />
          </Link>

          <div className="flex items-center gap-7">
            <nav
              aria-label="Primary"
              className="hidden items-center gap-7 text-sm font-semibold text-slate-700 lg:flex"
            >
              <a
                href="#scholarships"
                className="hover:text-[#0B1F3A] transition-colors"
              >
                Scholarships
              </a>

              {/* Partners Dropdown */}
              <div
                className="relative"
                onMouseEnter={() => setOpenMenu("PARTNERS")}
                onMouseLeave={() => setOpenMenu(null)}
              >
                <button
                  type="button"
                  aria-expanded={openMenu === "PARTNERS"}
                  onClick={() =>
                    setOpenMenu(openMenu === "PARTNERS" ? null : "PARTNERS")
                  }
                  className="inline-flex items-center gap-1.5 py-1 hover:text-[#0B1F3A] transition-colors"
                >
                  Partners
                  <svg
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`h-4 w-4 text-slate-400 transition-transform ${
                      openMenu === "PARTNERS" ? "rotate-180 text-amber-600" : ""
                    }`}
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
                {openMenu === "PARTNERS" && (
                  <div className="absolute left-0 top-full z-30 w-64 pt-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10">
                      <a
                        href="#scholarship-providers"
                        onClick={() => setOpenMenu(null)}
                        className="block rounded-lg px-3.5 py-2.5 hover:bg-slate-50 transition-colors"
                      >
                        <p className="text-sm font-semibold text-[#0B1F3A]">
                          Scholarship Providers
                        </p>
                        <p className="mt-0.5 text-xs font-normal text-slate-500">
                          Ministries, bilateral councils &amp; sponsors
                        </p>
                      </a>
                      <a
                        href="#universities"
                        onClick={() => setOpenMenu(null)}
                        className="block rounded-lg px-3.5 py-2.5 hover:bg-slate-50 transition-colors"
                      >
                        <p className="text-sm font-semibold text-[#0B1F3A]">
                          Universities
                        </p>
                        <p className="mt-0.5 text-xs font-normal text-slate-500">
                          Accredited institutes &amp; departments
                        </p>
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <a
                href="#guidelines"
                className="hover:text-[#0B1F3A] transition-colors"
              >
                Guidelines
              </a>

              {/* Grievances Dropdown */}
              <div
                className="relative"
                onMouseEnter={() => setOpenMenu("GRIEVANCES")}
                onMouseLeave={() => setOpenMenu(null)}
              >
                <button
                  type="button"
                  aria-expanded={openMenu === "GRIEVANCES"}
                  onClick={() =>
                    setOpenMenu(openMenu === "GRIEVANCES" ? null : "GRIEVANCES")
                  }
                  className="inline-flex items-center gap-1.5 py-1 hover:text-[#0B1F3A] transition-colors"
                >
                  Grievances
                  <svg
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`h-4 w-4 text-slate-400 transition-transform ${
                      openMenu === "GRIEVANCES" ? "rotate-180 text-amber-600" : ""
                    }`}
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
                {openMenu === "GRIEVANCES" && (
                  <div className="absolute left-0 top-full z-30 w-60 pt-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10">
                      <a
                        href="#grievances-student"
                        onClick={() => setOpenMenu(null)}
                        className="block rounded-lg px-3.5 py-2.5 hover:bg-slate-50 transition-colors"
                      >
                        <p className="text-sm font-semibold text-[#0B1F3A]">
                          Student
                        </p>
                        <p className="mt-0.5 text-xs font-normal text-slate-500">
                          Mission, ISA &amp; Zonal support desk
                        </p>
                      </a>
                      <a
                        href="#grievances-university"
                        onClick={() => setOpenMenu(null)}
                        className="block rounded-lg px-3.5 py-2.5 hover:bg-slate-50 transition-colors"
                      >
                        <p className="text-sm font-semibold text-[#0B1F3A]">
                          University
                        </p>
                        <p className="mt-0.5 text-xs font-normal text-slate-500">
                          Institutional &amp; VC escalation channel
                        </p>
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </nav>

            <div className="hidden items-center gap-2.5 sm:flex">
              <ThemeToggle />
              <Link
                href="/login"
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#14325c] transition-colors"
              >
                Sign Up / Login
              </Link>
              <Link
                href="/a2a-admin/login"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-amber-500/60 hover:bg-amber-50/40 hover:text-[#0B1F3A] transition-colors"
              >
                A2A Login
              </Link>
            </div>

            <div className="flex items-center gap-2 lg:hidden">
              <div className="sm:hidden">
                <ThemeToggle compact />
              </div>
              {/* Mobile Menu Toggle */}
              <button
                type="button"
                aria-label="Toggle Menu"
                onClick={() => setMobileOpen(!mobileOpen)}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
              >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
              >
                {mobileOpen ? (
                  <path d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-6 py-4 lg:hidden">
            <div className="space-y-3 text-sm font-semibold text-slate-800">
              <a
                href="#scholarships"
                onClick={() => setMobileOpen(false)}
                className="block py-1"
              >
                Scholarships
              </a>
              <div className="space-y-1.5 border-l-2 border-amber-500 pl-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Partners
                </p>
                <a
                  href="#scholarship-providers"
                  onClick={() => setMobileOpen(false)}
                  className="block py-0.5 text-slate-700"
                >
                  Scholarship Providers
                </a>
                <a
                  href="#universities"
                  onClick={() => setMobileOpen(false)}
                  className="block py-0.5 text-slate-700"
                >
                  Universities
                </a>
              </div>
              <a
                href="#guidelines"
                onClick={() => setMobileOpen(false)}
                className="block py-1"
              >
                Guidelines
              </a>
              <div className="space-y-1.5 border-l-2 border-amber-500 pl-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Grievances
                </p>
                <a
                  href="#grievances-student"
                  onClick={() => setMobileOpen(false)}
                  className="block py-0.5 text-slate-700"
                >
                  Student
                </a>
                <a
                  href="#grievances-university"
                  onClick={() => setMobileOpen(false)}
                  className="block py-0.5 text-slate-700"
                >
                  University
                </a>
              </div>
              <div className="flex flex-wrap gap-2.5 pt-3 sm:hidden">
                <Link
                  href="/login"
                  className="flex-1 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-center text-sm font-semibold text-white"
                >
                  Sign Up / Login
                </Link>
                <Link
                  href="/a2a-admin/login"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700"
                >
                  A2A Login
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
