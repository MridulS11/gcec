import Link from "next/link";

const portals = [
  {
    title: "Student Portal",
    subtitle: "Applicants, Scholars & Alumni",
    description:
      "Register with OTP verification, apply for scholarships with Save as Draft, track admission status, submit arrival details, and connect with the alumni network.",
    href: "/student",
    cta: "Enter Student Portal",
  },
  {
    title: "A2A Admin Portal",
    subtitle: "GCEC HQ, Missions & Zonal Offices",
    description:
      "Manage scholarship schemes, screen applications by country, route dossiers to universities, oversee department workflows, and publish CMS updates.",
    href: "/a2a",
    cta: "Enter A2A Portal",
  },
  {
    title: "Institute Portal",
    subtitle: "Universities, Departments & ISAs",
    description:
      "Manage department-scoped courses, review forwarded applications, request clarifications, issue Acceptance IDs, and track scholar onboarding.",
    href: "/institute",
    cta: "Enter Institute Portal",
  },
];

const quickLinks = [
  { label: "Scholarship Schemes", href: "#schemes" },
  { label: "Partner Universities", href: "#universities" },
  { label: "Guidelines & Manuals", href: "#guidelines" },
  { label: "Grievance Redressal", href: "#grievances" },
];

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Global Cultural Exchange Council
            </p>
            <p className="text-lg font-bold text-slate-900">
              A2A Scholarship Portal
            </p>
          </div>
          <div className="flex items-center gap-6">
            <nav aria-label="Primary" className="hidden gap-6 text-sm font-medium text-slate-600 md:flex">
              {quickLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  className="hover:text-slate-950 transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="flex items-center gap-2.5">
              <Link
                href="/login"
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
              >
                Sign Up / Login
              </Link>
              <Link
                href="/a2a-admin/login"
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                A2A Login
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
            <p className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
              Ministry of External Affairs · Admission to Alumni
            </p>
            <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              End-to-End Foreign Student Scholarship Management
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
              A unified, secure platform connecting international applicants,
              overseas Missions, GCEC headquarters, and partner universities
              from initial application through admission, onboarding, and alumni
              engagement.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/student"
                className="rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
              >
                Apply for Scholarship
              </Link>
              <a
                href="#portals"
                className="rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Select Portal
              </a>
            </div>
          </div>
        </section>

        <section id="portals" className="mx-auto max-w-6xl px-6 py-14">
          <h2 className="text-xl font-bold text-slate-900">Portal Access</h2>
          <p className="mt-1 text-sm text-slate-600">
            Choose your workspace to continue.
          </p>

          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {portals.map((portal) => (
              <div
                key={portal.title}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 shadow-xs"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                    {portal.subtitle}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">
                    {portal.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {portal.description}
                  </p>
                </div>
                <div className="mt-6">
                  <Link
                    href={portal.href}
                    className="inline-flex items-center text-sm font-semibold text-blue-700 hover:text-blue-900"
                  >
                    {portal.cta} →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          id="schemes"
          className="border-t border-slate-200 bg-white py-12"
        >
          <div className="mx-auto grid max-w-6xl gap-8 px-6 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Scholarship Schemes
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Explore active schemes, eligibility criteria, and academic
                timelines.
              </p>
            </div>
            <div id="universities">
              <h3 className="text-sm font-bold text-slate-900">
                Partner Universities
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Browse participating institutions, departments, and accredited
                courses.
              </p>
            </div>
            <div id="guidelines">
              <h3 className="text-sm font-bold text-slate-900">
                Guidelines &amp; Manuals
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Access application handbooks, video tutorials, and FAQs.
              </p>
            </div>
            <div id="grievances">
              <h3 className="text-sm font-bold text-slate-900">
                Grievance Redressal
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Submit and track queries with Missions, ISAs, Institutes, and
                HQ.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-100">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 py-6 text-xs text-slate-600 sm:flex-row sm:items-center">
          <p>© 2026 Global Cultural Exchange Council (GCEC). All rights reserved.</p>
          <p>GIGW, DBIM &amp; DPDP Act Compliant Architecture</p>
        </div>
      </footer>
    </div>
  );
}
