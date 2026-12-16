import { Suspense } from "react";
import { A2ASubpageShell } from "@/components/A2ASubpageShell";
import { AdminStudentsClient } from "@/components/AdminStudentsClient";

export default function ManageStudentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASubpageShell
        title="Manage Students"
        subtitle="Verify student personal & merit credentials, review full educational & course preferences, and refer validated students to institutes."
      >
        <AdminStudentsClient />
      </A2ASubpageShell>
    </Suspense>
  );
}
