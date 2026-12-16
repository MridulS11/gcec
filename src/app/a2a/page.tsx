import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/demo-session";
import { PortalShell } from "@/components/PortalShell";

async function A2AContent() {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    redirect("/a2a-admin/login");
  }

  return (
    <PortalShell
      session={session}
      portalTitle="A2A Super-Admin Portal"
      logoutRedirect="/a2a-admin/login"
      sections={[
        {
          title: "Manage Students",
          detail:
            "View and manage registered applicants, scholarship dossiers, Applicant IDs, and alumni records.",
          href: "/a2a/students",
          cta: "Manage Students →",
        },
        {
          title: "Manage Institutes",
          detail:
            "Onboard partner institutes, generate canonical Institute IDs, and oversee departments and courses.",
          href: "/a2a/institutes",
          cta: "Manage Institutes →",
        },
        {
          title: "Manage A2A Staff",
          detail:
            "Manage GCEC HQ, Overseas Mission, Zonal Office, and department-scoped staff accounts and roles.",
          href: "/a2a/staff",
          cta: "Manage A2A Staff →",
        },
      ]}
    />
  );
}

export default function A2APage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">Loading A2A Portal...</div>
      }
    >
      <A2AContent />
    </Suspense>
  );
}
