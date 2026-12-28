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
      className="rounded-2xl bg-white p-2.5 shadow-xl"
    >
      <div className="grid gap-4 sm:grid-cols-12 sm:items-end">
        <div className="sm:col-span-4">
          <label
            htmlFor="hero-degree-level"
            className="block pb-1 text-sm font-semibold text-slate-700"
          >
            Degree Level
          </label>
          <select
            id="hero-degree-level"
            value={level}
            onChange={(e) => setLevel(e.target.value as DegreeFilter)}
            className="h-11 w-full rounded-sm border border-slate-300 bg-white px-3 text-base text-slate-900"
          >
            <option value="ALL">All Academic Levels</option>
            <option value="UG">Undergraduate (UG)</option>
            <option value="PG">Postgraduate (PG)</option>
            <option value="PHD">Doctoral / Research</option>
          </select>
        </div>

        <div className="sm:col-span-5">
          <label
            htmlFor="hero-study-stream"
            className="block pb-1 text-sm font-semibold text-slate-700"
          >
            Field of Study
          </label>
          <select
            id="hero-study-stream"
            value={stream}
            onChange={(e) => setStream(e.target.value)}
            className="h-11 w-full rounded-sm border border-slate-300 bg-white px-3 text-base text-slate-900"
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
            className="h-11 w-full rounded-sm border border-brand px-4 text-base font-semibold text-blue-700 hover:bg-blue-50"
          >
            Find Schemes
          </button>
        </div>
      </div>
    </form>
  );
}
