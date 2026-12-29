"use client";

import { PaperPlane } from "./PaperPlane";

interface AuthBackgroundProps {
  dark?: boolean;
}

/** Static side panel for the sign-in screens. */
export function AuthBackground({ dark = false }: AuthBackgroundProps) {
  return (
    <>
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-0 right-0 overflow-hidden text-blue-600 lg:left-[38%]"
    >
      <svg aria-hidden="true" viewBox="0 0 400 400" fill="none" stroke="currentColor" className="ui-globe absolute -bottom-64 -right-64 h-[34rem] w-[34rem] opacity-20">
        <circle cx="200" cy="200" r="190" />
        <path d="M10 200h380M35 105h330M35 295h330" />
        {[0, 1, 2, 3].map((i) => (
          <ellipse key={i} cx="200" cy="200" rx="190" ry="190" style={{ animationDelay: `${i * -4}s` }} />
        ))}
      </svg>
      <svg aria-hidden="true" viewBox="0 0 300 200" fill="none" stroke="currentColor" strokeWidth="1.5" className="absolute -right-6 top-4 w-72 opacity-35">
        <path className="ui-flight-trail" d="M10 30C90 0 190 60 290 170" strokeDasharray="3 7" />
        <circle cx="10" cy="30" r="4" fill="currentColor" />
        <circle cx="290" cy="170" r="4" fill="currentColor" />
      </svg>
      <PaperPlane className="absolute bottom-10 left-8 w-44 opacity-50" />
    </div>
    <aside
      className={`absolute inset-y-0 left-0 hidden w-[38%] flex-col justify-center px-12 text-white xl:px-16 lg:flex ${
        dark ? "bg-canvas" : "bg-brand"
      }`}
    >
      <PaperPlane className="mb-4 w-40 text-white/70" />
      <p className="font-display text-4xl font-semibold leading-tight">
        From admission to alumni.
      </p>
      <ol className="ui-stages mt-10 max-w-sm">
        {[
          "OTP Registration & Application",
          "Overseas Mission Screening",
          "Department-Level Admission",
          "FRRO Onboarding & Alumni Network",
        ].map((stage, i) => (
          <li key={stage} className="flex gap-4 border-t border-white/20 py-3.5 text-base text-white/85">
            <span className="font-display w-4 text-white">{i + 1}</span>
            {stage}
          </li>
        ))}
      </ol>
    </aside>
    </>
  );
}
