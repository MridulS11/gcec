import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/demo-session";
import { PortalShell } from "@/components/PortalShell";

async function InstituteContent() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    redirect("/login");
  }

  return (
    <PortalShell
      session={session}
      portalTitle="Institute Portal"
      logoutRedirect="/login"
      sections={[
        {
          title: "Departments & Courses",
          detail: "Manage institute departments and courses (e.g., PC-BEAI-26).",
        },
        {
          title: "Admission Scrutiny & Acceptance IDs",
          detail: "Review forwarded dossiers, request clarifications, and issue Acceptance IDs.",
        },
        {
          title: "Scholar Onboarding & Grievances",
          detail: "Track scholar arrivals, FRRO registrations, and VC-level grievances.",
        },
      ]}
    />
  );
}

export default function InstitutePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading Institute Portal...</div>}>
      <InstituteContent />
    </Suspense>
  );
}
