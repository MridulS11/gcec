import Link from "next/link";
import type { SessionPayload } from "@/lib/demo-session";
import { PortalHeaderActions } from "./PortalHeaderActions";
import { GcecLogo } from "./GcecLogo";

export function PortalShell({
  session,
  portalTitle,
  sections,
  logoutRedirect = "/",
}: {
  session: SessionPayload;
  portalTitle: string;
  sections: { title: string; detail: string; href?: string; cta?: string }[];
  logoutRedirect?: string;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <div className="border-b border-slate-800 bg-brand text-slate-200">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-1.5 text-xs">
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            GCEC · Authenticated Workspace
          </span>
          <span className="text-amber-300 font-semibold">{portalTitle}</span>
        </div>
      </div>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="focus:outline-none">
            <GcecLogo
              portalEnd={
                session.portal === "STUDENT"
                  ? "Student End"
                  : session.portal === "INSTITUTE"
                    ? "Institute End"
                    : "Admin End"
              }
            />
          </Link>
          <PortalHeaderActions
            name={session.name}
            email={session.email}
            role={session.role}
            portalLabel={portalTitle}
            logoutRedirect={logoutRedirect}
          />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <div className="ui-section p-6">
          <div className="inline-flex items-center gap-2 rounded-sm border border-amber-200 bg-amber-50 px-3 py-0.5 text-xs font-bold text-amber-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Active Session · {portalTitle}
          </div>
          <h1 className="font-display mt-2.5 text-2xl font-semibold text-brand sm:text-3xl">
            Welcome, {session.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {session.email} · {session.organizationLabel}
          </p>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((sec, idx) => {
            const cardInner = (
              <>
                <div>
                  <span className="font-mono text-xs font-bold text-amber-600">
                    0{idx + 1}
                  </span>
                  <h2 className="mt-2 text-base font-bold text-brand">
                    {sec.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {sec.detail}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between">
                  <div className="h-1 w-10 rounded-full bg-brand" />
                  {sec.href && (
                    <span className="text-xs font-bold text-blue-700">
                      {sec.cta || "Open →"}
                    </span>
                  )}
                </div>
              </>
            );

            return sec.href ? (
              <Link
                key={sec.title}
                href={sec.href}
                className="flex flex-col justify-between ui-section p-6 transition-all"
              >
                {cardInner}
              </Link>
            ) : (
              <div
                key={sec.title}
                className="flex flex-col justify-between ui-section p-6 transition-shadow"
              >
                {cardInner}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
