import { Suspense } from "react";
import { A2ASidebarShell } from "@/components/A2ASubpageShell";

export default function ManageInstitutesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASidebarShell initialTab="INSTITUTES" />
    </Suspense>
  );
}
