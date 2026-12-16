"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DegreeFilter } from "./HeroQuickFinder";

interface SchemeItem {
  code: string;
  title: string;
  provider: string;
  levels: ("UG" | "PG" | "PHD")[];
  levelLabel: string;
  streams: string[];
  coverage: string;
  cycle: string;
  seats: string;
}

const SCHEMES: SchemeItem[] = [
  {
    code: "GCEC-GCS-26",
    title: "General Cultural Exchange Scholarship Scheme",
    provider: "GCEC · Ministry of External Affairs",
    levels: ["UG", "PG", "PHD"],
    levelLabel: "UG · PG · PhD",
    streams: ["ALL", "STEM", "POLICY", "SCIENCES"],
    coverage: "100% Tuition · Monthly Living Stipend · Campus Accommodation",
    cycle: "2026–27 Cycle Open",
    seats: "2,400 Awards",
  },
  {
    code: "GCEC-STEM-26",
    title: "Global Frontier AI, Computing & Engineering Fellowship",
    provider: "Consortium of Technical Universities & GCEC",
    levels: ["UG", "PG"],
    levelLabel: "UG · PG",
    streams: ["ALL", "STEM"],
    coverage: "100% Tuition · Research Lab Grant · Return Airfare",
    cycle: "2026–27 Cycle Open",
    seats: "1,500 Awards",
  },
  {
    code: "GCEC-DRF-26",
    title: "International Doctoral & Post-Doctoral Research Grant",
    provider: "National Research Foundation & GCEC",
    levels: ["PHD"],
    levelLabel: "Doctoral / PhD",
    streams: ["ALL", "STEM", "POLICY", "SCIENCES"],
    coverage: "Full Fellowship · Fieldwork Contingency · Medical Cover",
    cycle: "2026–27 Cycle Open",
    seats: "850 Awards",
  },
  {
    code: "GCEC-BHP-26",
    title: "Bilateral Diplomatic Heritage & Public Policy Fellowship",
    provider: "Overseas Diplomatic Missions & Partner Councils",
    levels: ["PG", "PHD"],
    levelLabel: "PG · PhD",
    streams: ["ALL", "POLICY"],
    coverage: "100% Tuition · Stipend · Diplomatic Immersion Seminar",
    cycle: "2026–27 Cycle Open",
    seats: "1,100 Awards",
  },
];

const TABS: { id: DegreeFilter; label: string }[] = [
  { id: "ALL", label: "All Schemes" },
  { id: "UG", label: "Undergraduate" },
  { id: "PG", label: "Postgraduate" },
  { id: "PHD", label: "Doctoral & Research" },
];

export function FeaturedScholarships() {
  const [activeLevel, setActiveLevel] = useState<DegreeFilter>("ALL");
  const [activeStream, setActiveStream] = useState<string>("ALL");

  useEffect(() => {
    function onFilter(e: Event) {
      const custom = e as CustomEvent<{ level: DegreeFilter; stream: string }>;
      if (custom.detail) {
        setActiveLevel(custom.detail.level);
        setActiveStream(custom.detail.stream);
      }
    }
    window.addEventListener("gcec:filter-schemes", onFilter);
    return () => window.removeEventListener("gcec:filter-schemes", onFilter);
  }, []);

  const filtered = SCHEMES.filter((item) => {
    const levelOk = activeLevel === "ALL" || item.levels.includes(activeLevel);
    const streamOk =
      activeStream === "ALL" || item.streams.includes(activeStream);
    return levelOk && streamOk;
  });

  return (
    <section
      id="scholarships"
      className="border-b border-slate-200/80 bg-slate-50/70 py-18 lg:py-22"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-amber-700">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Active Funding Programmes
            </div>
            <h2 className="font-display mt-2.5 text-3xl font-semibold tracking-tight text-[#0B1F3A] sm:text-4xl">
              Featured Scholarship{" "}
              <em className="font-normal italic text-blue-700">Schemes</em>
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              Administered jointly by GCEC headquarters, overseas Missions, and
              accredited partner institutions with full digital status tracking.
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveLevel(tab.id);
                  setActiveStream("ALL");
                }}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeLevel === tab.id
                    ? "bg-[#0B1F3A] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-9 grid gap-5 md:grid-cols-2">
          {filtered.map((scheme) => (
            <article
              key={scheme.code}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs transition-all hover:border-blue-300 hover:shadow-md"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700">
                      {scheme.code}
                    </span>
                    <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800">
                      {scheme.levelLabel}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                    {scheme.cycle}
                  </span>
                </div>

                <h3 className="mt-4 text-lg font-bold text-[#0B1F3A] group-hover:text-blue-800 transition-colors">
                  {scheme.title}
                </h3>
                <p className="mt-1 text-xs font-semibold text-amber-700">
                  Provider: {scheme.provider}
                </p>

                <p className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700">
                  {scheme.coverage}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                <span className="text-xs font-semibold text-slate-500">
                  Allocation:{" "}
                  <strong className="text-slate-800">{scheme.seats}</strong>
                </span>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-[#0B1F3A]"
                >
                  Check Eligibility &amp; Apply
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </article>
          ))}
        </div>

        {/* Partner Scholarship Providers Strip */}
        <div
          id="scholarship-providers"
          className="mt-10 rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-2xs"
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
                Partner Scholarship Providers
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[#0B1F3A]">
                Co-funded across diplomatic missions, research councils, and
                bilateral cultural trusts
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold text-slate-700">
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                Ministry of External Affairs
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                Bilateral Cultural Councils
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                National Research Foundations
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                Technical University Consortia
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
