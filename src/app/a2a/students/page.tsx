import type { Metadata } from "next";
import { Suspense } from "react";
import { A2ASidebarShell } from "@/components/A2ASubpageShell";

export const metadata: Metadata = { title: "Manage Students — GCEC" };

export default function ManageStudentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading...</div>}>
      <A2ASidebarShell initialTab="STUDENTS" />
    </Suspense>
  );
}
