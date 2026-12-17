import Link from "next/link";
import type { SessionPayload } from "@/lib/demo-session";
import { LogoutButton } from "./LogoutButton";
import { InviteNotifications } from "./InviteNotifications";
import { GcecLogo } from "./GcecLogo";
import { ThemeToggle } from "./ThemeToggle";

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
      <div className="border-b border-slate-800 bg-[#0B1F3A] text-slate-200">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-1.5 text-[11px]">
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
            <GcecLogo />
          </Link>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-bold text-[#0B1F3A]">{session.name}</p>
              <p className="text-xs text-slate-500">
                {session.role} · {session.organizationLabel}
              </p>
            </div>
            <ThemeToggle />
            <InviteNotifications />
            <LogoutButton redirectTo={logoutRedirect} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Active Session · {portalTitle}
          </div>
          <h1 className="font-display mt-2.5 text-2xl font-semibold text-[#0B1F3A] sm:text-3xl">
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
                  <h2 className="mt-2 text-base font-bold text-[#0B1F3A]">
                    {sec.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {sec.detail}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between">
                  <div className="h-1 w-10 rounded-full bg-[#0B1F3A]" />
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
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs transition-all hover:border-blue-300 hover:shadow-md"
              >
                {cardInner}
              </Link>
            ) : (
              <div
                key={sec.title}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs transition-shadow hover:shadow-md"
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
