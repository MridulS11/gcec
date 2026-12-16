"use client";

import Link from "next/link";
import { useState } from "react";

type OpenMenu = "PARTNERS" | "GRIEVANCES" | null;

export function SiteHeader() {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
            Global Cultural Exchange Council
          </p>
          <p className="text-lg font-bold text-slate-900">
            A2A Scholarship Portal
          </p>
        </div>

        <div className="flex items-center gap-6">
          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex"
          >
            <a
              href="#scholarships"
              className="hover:text-slate-950 transition-colors"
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
                className="inline-flex items-center gap-1 hover:text-slate-950 transition-colors"
              >
                Partners <span className="text-[10px]">▾</span>
              </button>
              {openMenu === "PARTNERS" && (
                <div className="absolute left-0 top-full z-20 w-52 pt-2">
                  <div className="rounded-md border border-slate-200 bg-white py-1.5 shadow-md">
                    <a
                      href="#scholarship-providers"
                      onClick={() => setOpenMenu(null)}
                      className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                    >
                      Scholarship Providers
                    </a>
                    <a
                      href="#universities"
                      onClick={() => setOpenMenu(null)}
                      className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                    >
                      Universities
                    </a>
                  </div>
                </div>
              )}
            </div>

            <a
              href="#guidelines"
              className="hover:text-slate-950 transition-colors"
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
                className="inline-flex items-center gap-1 hover:text-slate-950 transition-colors"
              >
                Grievances <span className="text-[10px]">▾</span>
              </button>
              {openMenu === "GRIEVANCES" && (
                <div className="absolute left-0 top-full z-20 w-44 pt-2">
                  <div className="rounded-md border border-slate-200 bg-white py-1.5 shadow-md">
                    <a
                      href="#grievances-student"
                      onClick={() => setOpenMenu(null)}
                      className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                    >
                      Student
                    </a>
                    <a
                      href="#grievances-university"
                      onClick={() => setOpenMenu(null)}
                      className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                    >
                      University
                    </a>
                  </div>
                </div>
              )}
            </div>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
            >
              Sign Up / Login
            </Link>
            <Link
              href="/a2a-admin/login"
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              A2A Login
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
