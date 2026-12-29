import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/demo-session";
import { GcecLogo } from "@/components/GcecLogo";
import { LogoutButton } from "@/components/LogoutButton";
import { InviteNotifications } from "@/components/InviteNotifications";
import { ThemeToggle } from "@/components/ThemeToggle";
import { StudentInstituteDetailView } from "@/components/StudentInstituteDetailView";

export const metadata: Metadata = { title: "Institute Details — GCEC" };

async function InstituteDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    redirect("/login");
  }

  const { id } = await params;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <div className="border-b border-slate-800 bg-brand text-slate-200">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-1.5 text-xs sm:px-6">
          <span className="inline-flex shrink-0 items-center gap-2 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            GCEC · Student Portal
          </span>
          <span className="min-w-0 truncate font-semibold text-amber-300">
            {session.email}
          </span>
        </div>
      </div>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3.5">
          <Link href="/" className="min-w-0 focus:outline-none">
            <GcecLogo portalEnd="Student End" />
          </Link>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <InviteNotifications />
            <LogoutButton redirectTo="/login" />
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex w-full flex-1 flex-col">
        <StudentInstituteDetailView instituteId={id} />
      </main>
    </div>
  );
}

export default function StudentInstituteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Loading institute page...
        </div>
      }
    >
      <InstituteDetailContent params={params} />
    </Suspense>
  );
}
