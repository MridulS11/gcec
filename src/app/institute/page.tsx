import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/demo-session";
import { GcecLogo } from "@/components/GcecLogo";
import { PortalHeaderActions } from "@/components/PortalHeaderActions";
import { InstituteWorkspace } from "@/components/InstituteWorkspace";

export const metadata: Metadata = { title: "Institute Portal — GCEC" };

async function InstituteContent() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    redirect("/login");
  }

  return (
    <div className="min-h-screen lg:h-dvh lg:overflow-hidden flex flex-col bg-slate-50 text-slate-900 font-sans">
      <div className="shrink-0 border-b border-slate-800 bg-brand text-slate-200">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-1.5 text-xs sm:px-6">
          <span className="inline-flex shrink-0 items-center gap-2 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            <span className="hidden sm:inline">GCEC · Institute Management Workspace</span>
            <span className="sm:hidden">GCEC · Institute</span>
          </span>
          <span className="min-w-0 truncate font-semibold text-amber-300">
            {session.email}
          </span>
        </div>
      </div>

      <header className="shrink-0 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3.5">
          <Link href="/" className="min-w-0 focus:outline-none">
            <GcecLogo portalEnd="Institute End" />
          </Link>
          <PortalHeaderActions
            name={session.name}
            email={session.email}
            role={session.role}
            portalLabel="Institute Portal"
            logoutRedirect="/login"
          />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex w-full flex-1 min-h-0 flex-col lg:overflow-y-auto">
        <InstituteWorkspace />
      </main>
    </div>
  );
}

export default function InstitutePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Loading Institute Portal...
        </div>
      }
    >
      <InstituteContent />
    </Suspense>
  );
}
