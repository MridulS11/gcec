import { Suspense } from "react";
import { A2ASubpageShell } from "@/components/A2ASubpageShell";

export default function ManageInstitutesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASubpageShell
        title="Manage Institutes"
        subtitle="Onboard partner institutes, assign canonical Institute IDs, and manage departments & courses."
      >
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Institute management workspace ready to be built.
        </div>
      </A2ASubpageShell>
    </Suspense>
  );
}
