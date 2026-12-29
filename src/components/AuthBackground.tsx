"use client";

import { PaperPlane } from "./PaperPlane";

interface AuthBackgroundProps {
  dark?: boolean;
}

/** Static side panel for the sign-in screens. */
export function AuthBackground({ dark = false }: AuthBackgroundProps) {
  return (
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
  );
}
