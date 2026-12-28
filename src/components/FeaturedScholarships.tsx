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
      className="border-t border-slate-200 py-20"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <h2 className="font-display text-3xl font-semibold text-slate-900 sm:text-4xl">
              Featured Scholarship Schemes
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              Administered jointly by GCEC headquarters, overseas Missions, and
              accredited partner institutions with full digital status tracking.
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveLevel(tab.id);
                  setActiveStream("ALL");
                }}
                className={`rounded-sm px-3.5 py-2 text-sm font-semibold transition-colors ${
                  activeLevel === tab.id
                    ? "bg-brand text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <ul className="mt-9 border-t-2 border-brand">
          {filtered.map((scheme) => (
            <li
              key={scheme.code}
              className="group grid gap-x-10 gap-y-3 border-b border-slate-200 py-6 transition-colors hover:bg-slate-50 lg:grid-cols-12"
            >
              <div className="lg:col-span-5">
                <h3 className="font-display text-2xl font-semibold text-slate-900">
                  {scheme.title}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {scheme.provider} <span className="ml-2 font-mono text-xs">{scheme.code}</span>
                </p>
              </div>
              <div className="text-base leading-relaxed text-slate-700 lg:col-span-4">
                <p>{scheme.coverage}</p>
              </div>
              <div className="text-sm text-slate-600 lg:col-span-3 lg:text-right">
                <p>{scheme.levelLabel}</p>
                <p>
                  {scheme.seats}, {scheme.cycle}
                </p>
                <Link
                  href="/login"
                  className="mt-2 inline-block font-semibold text-blue-700 underline underline-offset-4 hover:decoration-2"
                >
                  Check Eligibility &amp; Apply
                </Link>
              </div>
            </li>
          ))}
        </ul>

        <p id="scholarship-providers" className="mt-6 max-w-4xl text-sm leading-relaxed text-slate-600">
          <strong className="text-slate-900">Partner Scholarship Providers:</strong>{" "}
          Ministry of External Affairs, Bilateral Cultural Councils, National
          Research Foundations and Technical University Consortia.
        </p>
      </div>
    </section>
  );
}
