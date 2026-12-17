import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/demo-session";
import { GcecLogo } from "@/components/GcecLogo";
import { LogoutButton } from "@/components/LogoutButton";
import { InviteNotifications } from "@/components/InviteNotifications";
import { StudentOnboardingForm } from "@/components/StudentOnboardingForm";
import { ThemeToggle } from "@/components/ThemeToggle";

async function StudentContent() {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <div className="border-b border-slate-800 bg-[#0B1F3A] text-slate-200">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-1.5 text-[11px]">
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            GCEC · Student Portal
          </span>
          <span className="font-semibold text-amber-300">{session.email}</span>
        </div>
      </div>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="focus:outline-none">
            <GcecLogo />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <InviteNotifications />
            <LogoutButton redirectTo="/login" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-6 py-10">
        <StudentOnboardingForm />
      </main>
    </div>
  );
}

export default function StudentPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Loading Student Portal...
        </div>
      }
    >
      <StudentContent />
    </Suspense>
  );
}
