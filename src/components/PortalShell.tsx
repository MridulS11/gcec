import Link from "next/link";
import type { SessionPayload } from "@/lib/demo-session";
import { LogoutButton } from "./LogoutButton";

export function PortalShell({
  session,
  portalTitle,
  sections,
  logoutRedirect = "/",
}: {
  session: SessionPayload;
  portalTitle: string;
  sections: { title: string; detail: string }[];
  logoutRedirect?: string;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-sm font-bold text-slate-900">
              GCEC · A2A
            </Link>
            <span className="text-slate-300">/</span>
            <span className="text-sm font-semibold text-blue-700">
              {portalTitle}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-slate-900">
                {session.name}
              </p>
              <p className="text-xs text-slate-500">
                {session.role} · {session.organizationLabel}
              </p>
            </div>
            <LogoutButton redirectTo={logoutRedirect} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
            Active Session
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Welcome, {session.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {session.email} · {session.organizationLabel}
          </p>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((sec) => (
            <div
              key={sec.title}
              className="rounded-lg border border-slate-200 bg-white p-5"
            >
              <h2 className="text-sm font-bold text-slate-900">{sec.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{sec.detail}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
