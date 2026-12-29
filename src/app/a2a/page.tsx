import type { Metadata } from "next";
import { Suspense } from "react";
import { A2ASidebarShell } from "@/components/A2ASubpageShell";

export const metadata: Metadata = { title: "A2A Portal — GCEC" };

export default function A2APage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">Loading A2A Portal...</div>
      }
    >
      <A2ASidebarShell initialTab="STUDENTS" />
    </Suspense>
  );
}
