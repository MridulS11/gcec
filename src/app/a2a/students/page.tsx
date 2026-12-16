import { Suspense } from "react";
import { A2ASubpageShell } from "@/components/A2ASubpageShell";

export default function ManageStudentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASubpageShell
        title="Manage Students"
        subtitle="View and manage applicants, active scholars, Applicant IDs, and alumni records."
      >
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Student management workspace ready to be built.
        </div>
      </A2ASubpageShell>
    </Suspense>
  );
}
