import { Suspense } from "react";
import { A2ASubpageShell } from "@/components/A2ASubpageShell";
import { AdminInstitutesClient } from "@/components/AdminInstitutesClient";

export default function ManageInstitutesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASubpageShell
        title="Manage Institutes"
        subtitle="Validate pending institutes to list them for students and unlock their department and course operations."
      >
        <AdminInstitutesClient />
      </A2ASubpageShell>
    </Suspense>
  );
}
