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
          title: "Departments, Schemes & Missions",
          detail: "Manage GCEC departments, scholarship schemes, and Mission screening.",
        },
        {
          title: "Institutes & HQ Scrutiny",
          detail: "Onboard institutes (PC-USCASA-26) and route applications to universities.",
        },
        {
          title: "CMS, Grievances & Audit Trail",
          detail: "Oversee CMS approvals, Zoho grievance escalations, and security audit logs.",
        },
      ]}
    />
  );
}

export default function A2APage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading A2A Portal...</div>}>
      <A2AContent />
    </Suspense>
  );
}
