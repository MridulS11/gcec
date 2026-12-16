"use client";

import { useState } from "react";

export type DegreeFilter = "ALL" | "UG" | "PG" | "PHD";

export function HeroQuickFinder() {
  const [level, setLevel] = useState<DegreeFilter>("ALL");
  const [stream, setStream] = useState("ALL");

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("gcec:filter-schemes", {
          detail: { level, stream },
        }),
      );
      document
        .getElementById("scholarships")
        ?.scrollIntoView({ behavior: "smooth" });
    }
  }

  return (
    <form
      onSubmit={handleSearch}
      aria-label="Quick scholarship eligibility finder"
      className="mt-7 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-lg shadow-slate-900/5"
    >
      <div className="grid gap-2 sm:grid-cols-12 sm:items-center">
        <div className="sm:col-span-4">
          <label
            htmlFor="hero-degree-level"
            className="block px-2.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400"
          >
            Degree Level
          </label>
          <select
            id="hero-degree-level"
            value={level}
            onChange={(e) => setLevel(e.target.value as DegreeFilter)}
            className="w-full bg-transparent px-2.5 pb-1.5 pt-0.5 text-xs font-semibold text-slate-900 focus:outline-none"
          >
            <option value="ALL">All Academic Levels</option>
            <option value="UG">Undergraduate (UG)</option>
            <option value="PG">Postgraduate (PG)</option>
            <option value="PHD">Doctoral / Research</option>
          </select>
        </div>

        <div className="border-t border-slate-100 pt-1.5 sm:col-span-5 sm:border-l sm:border-t-0 sm:pl-2 sm:pt-0">
          <label
            htmlFor="hero-study-stream"
            className="block px-2.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400"
          >
            Field of Study
          </label>
          <select
            id="hero-study-stream"
            value={stream}
            onChange={(e) => setStream(e.target.value)}
            className="w-full bg-transparent px-2.5 pb-1.5 pt-0.5 text-xs font-semibold text-slate-900 focus:outline-none"
          >
            <option value="ALL">All Accredited Disciplines</option>
            <option value="STEM">Computer Science, AI &amp; Engineering</option>
            <option value="POLICY">Humanities, Diplomacy &amp; Policy</option>
            <option value="SCIENCES">Sciences &amp; Applied Research</option>
          </select>
        </div>

        <div className="sm:col-span-3">
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-3 text-xs font-bold text-white shadow-xs hover:bg-amber-700 transition-colors"
          >
            Find Schemes
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </form>
  );
}
