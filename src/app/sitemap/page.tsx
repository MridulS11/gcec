import type { Metadata } from "next";
import Link from "next/link";
import { GcecLogo } from "@/components/GcecLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export const metadata: Metadata = { title: "Sitemap — A2A Portal (GCEC)" };

const groups = [
  {
    heading: "Public pages",
    links: [
      ["/", "Home"],
      ["/#scholarships", "Featured scholarship schemes"],
      ["/#how-it-works", "A2A process stages"],
      ["/#guidelines", "Eligibility and guidelines"],
      ["/#universities", "Partner universities"],
      ["/#grievances-student", "Student redressal"],
      ["/#grievances-university", "University escalation"],
    ],
  },
  {
    heading: "Sign in",
    links: [
      ["/login", "Student and institute sign up or login"],
      ["/a2a-admin/login", "A2A official login"],
    ],
  },
  {
    heading: "Portals (sign-in required)",
    links: [
      ["/student", "Student portal"],
      ["/institute", "Institute portal"],
      ["/a2a", "A2A portal"],
    ],
  },
];

export default function SitemapPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-6 py-3.5">
          <Link href="/">
            <GcecLogo />
          </Link>
          <ThemeToggle compact />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <h1 className="font-display text-3xl font-semibold">Sitemap</h1>
        <div className="mt-8 grid gap-10 sm:grid-cols-3">
          {groups.map((group) => (
            <section key={group.heading} className="ui-section pt-4">
              <h2 className="font-display text-xl font-semibold">{group.heading}</h2>
              <ul className="mt-3 space-y-2">
                {group.links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href} className="text-blue-700 underline underline-offset-4">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
