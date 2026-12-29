import type { Metadata } from "next";
import { Suspense } from "react";
import { A2ASidebarShell } from "@/components/A2ASubpageShell";

export const metadata: Metadata = { title: "Manage A2A Staff — GCEC" };

export default function ManageA2AStaffPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASidebarShell initialTab="STAFF" />
    </Suspense>
  );
}
