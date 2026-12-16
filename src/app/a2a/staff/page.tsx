import { Suspense } from "react";
import { A2ASubpageShell } from "@/components/A2ASubpageShell";

export default function ManageA2AStaffPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASubpageShell
        title="Manage A2A Staff"
        subtitle="Manage GCEC HQ, Overseas Mission, Zonal Office, and department-scoped staff accounts."
      >
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          A2A Staff management workspace ready to be built.
        </div>
      </A2ASubpageShell>
    </Suspense>
  );
}
