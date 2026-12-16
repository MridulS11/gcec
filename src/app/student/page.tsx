import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/demo-session";
import { PortalShell } from "@/components/PortalShell";

async function StudentContent() {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    redirect("/login");
  }

  return (
    <PortalShell
      session={session}
      portalTitle="Student Portal"
      logoutRedirect="/login"
      sections={[
        {
          title: "My Scholarship Applications",
          detail: "Continue saved drafts or submit new scheme applications.",
        },
        {
          title: "Admission & Acceptance Status",
          detail: "Track Mission screening, university scrutiny, and Acceptance ID.",
        },
        {
          title: "Onboarding & Grievances",
          detail: "Upload visa/travel/FRRO details or raise a support ticket.",
        },
      ]}
    />
  );
}

export default function StudentPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading Student Portal...</div>}>
      <StudentContent />
    </Suspense>
  );
}
