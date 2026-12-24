import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/demo-session";
import { resolveSessionDbUser } from "@/lib/totp-user";
import { GcecLogo } from "./GcecLogo";
import { PortalHeaderActions } from "./PortalHeaderActions";
import { A2AMfaGate } from "./A2AMfaGate";
import { A2AWorkspace, type A2ASidebarTab } from "./A2AWorkspace";

export async function A2ASubpageShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    redirect("/a2a-admin/login");
  }
  const dbUser = await resolveSessionDbUser(session);
  const hasMfa = Boolean(dbUser?.totpEnabled && dbUser?.totpSecretEncrypted);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <div className="border-b border-slate-800 bg-[#0B1F3A] text-slate-200">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-1.5 text-[11px] sm:px-6">
          <span className="inline-flex shrink-0 items-center gap-2 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            <span className="hidden sm:inline">GCEC · A2A Super-Admin Workspace</span>
            <span className="sm:hidden">GCEC · A2A Admin</span>
          </span>
          <span className="min-w-0 truncate font-semibold text-amber-300">
            {session.email}
          </span>
        </div>
      </div>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3.5">
          <Link href="/" className="min-w-0 focus:outline-none">
            <GcecLogo portalEnd="Admin End" />
          </Link>
          <PortalHeaderActions
            name={session.name}
            email={session.email}
            role={session.role}
            portalLabel="A2A Portal"
            logoutRedirect="/a2a-admin/login"
            requireMfa
          />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        {!hasMfa ? (
          <A2AMfaGate />
        ) : (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h1 className="font-display text-2xl font-semibold text-[#0B1F3A]">
                {title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
            </div>

            {children && <div className="mt-6">{children}</div>}
          </>
        )}
      </main>
    </div>
  );
}

export async function A2ASidebarShell({
  initialTab = "STUDENTS",
}: {
  initialTab?: A2ASidebarTab;
}) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    redirect("/a2a-admin/login");
  }
  const dbUser = await resolveSessionDbUser(session);
  const hasMfa = Boolean(dbUser?.totpEnabled && dbUser?.totpSecretEncrypted);

  return (
    <div className="min-h-screen lg:h-dvh lg:overflow-hidden flex flex-col bg-slate-50 text-slate-900 font-sans">
      <div className="shrink-0 border-b border-slate-800 bg-[#0B1F3A] text-slate-200">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-1.5 text-[11px] sm:px-6">
          <span className="inline-flex shrink-0 items-center gap-2 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            <span className="hidden sm:inline">GCEC · A2A Super-Admin Workspace</span>
            <span className="sm:hidden">GCEC · A2A Admin</span>
          </span>
          <span className="min-w-0 truncate font-semibold text-amber-300">
            {session.email}
          </span>
        </div>
      </div>

      <header className="shrink-0 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3.5">
          <Link href="/" className="min-w-0 focus:outline-none">
            <GcecLogo portalEnd="Admin End" />
          </Link>
          <PortalHeaderActions
            name={session.name}
            email={session.email}
            role={session.role}
            portalLabel="A2A Portal"
            logoutRedirect="/a2a-admin/login"
            requireMfa
          />
        </div>
      </header>

      <main className="flex w-full flex-1 min-h-0 flex-col lg:overflow-y-auto">
        {!hasMfa ? <A2AMfaGate /> : <A2AWorkspace initialTab={initialTab} />}
      </main>
    </div>
  );
}
