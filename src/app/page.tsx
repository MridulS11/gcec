import Image from "next/image";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroQuickFinder } from "@/components/HeroQuickFinder";
import { FeaturedScholarships } from "@/components/FeaturedScholarships";
import { GcecLogo } from "@/components/GcecLogo";

const lifecycleSteps = [
  {
    num: "01",
    tag: "Intake & Drafts",
    title: "OTP Registration & Application",
    description:
      "Create an OTP-verified profile, save multi-step applications as drafts, upload credentials, and receive a global Applicant ID (e.g., 26-BEAI-000001).",
    accent: "bg-amber-500",
  },
  {
    num: "02",
    tag: "Diplomatic Review",
    title: "Overseas Mission Screening",
    description:
      "Country-scoped Missions verify academic records, confirm nomination, record scholar acceptance, and forward dossiers to GCEC Headquarters.",
    accent: "bg-blue-600",
  },
  {
    num: "03",
    tag: "Academic Scrutiny",
    title: "Department-Level Admission",
    description:
      "University HODs evaluate course fit (e.g., PC-BEAI-26) in isolated department queues, while Vice-Chancellors issue institute-wide Acceptance IDs.",
    accent: "bg-[#0B1F3A]",
  },
  {
    num: "04",
    tag: "Arrival to Alumni",
    title: "FRRO Onboarding & Alumni Network",
    description:
      "Record visa, travel, FRRO registration, and Zonal check-in on arrival, transitioning seamlessly into the global GCEC Alumni directory upon graduation.",
    accent: "bg-emerald-600",
  },
];

const metrics = [
  { value: "135+", label: "Overseas Diplomatic Missions" },
  { value: "190+", label: "Accredited Partner Universities" },
  { value: "6,500+", label: "Annual Funded Scholarships" },
  { value: "100%", label: "Digital Mission-to-Alumni Audit" },
];

const faqs = [
  {
    q: "How does the GCEC A2A Portal coordinate between Missions and Universities?",
    a: "Applications submitted on A2A are first screened by the applicant's respective overseas Mission. Once confirmed and accepted by the scholar, GCEC HQ routes the verified dossier directly to the preferred university department for academic scrutiny.",
    defaultOpen: true,
  },
  {
    q: "Can I save my scholarship application and complete document uploads later?",
    a: "Yes. Every scheme form supports full Save-as-Draft persistence for personal details, academic preferences, and uploaded documents until you lock final submission.",
    defaultOpen: false,
  },
  {
    q: "How are Applicant IDs and Acceptance IDs structured?",
    a: "Upon submission, applicants receive a global A2A Applicant ID (YY-CourseCode-000001). Once a university confirms admission, an institute-wide Acceptance ID (YY-CourseCode-Ins-000001) is atomically issued for visa and FRRO onboarding.",
    defaultOpen: false,
  },
  {
    q: "How does department-level access work for Partner Universities?",
    a: "Each onboarded institute (e.g., PC-USCASA-26) maintains strict department isolation: Academic HODs only review applications for their department's courses, ISAs manage arrival and FRRO records, and the Vice-Chancellor / Registrar holds institute-wide oversight.",
    defaultOpen: false,
  },
];

export default function Home() {
  return (
    <div id="top" className="min-h-screen flex flex-col bg-white text-slate-900">
      <SiteHeader />

      <main className="flex-1">
        {/* 1. Hero Section with Real People Photography & Professional Accent */}
        <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white">
          {/* Subtle architectural background grid accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:28px_28px] opacity-30"
          />

          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 py-14 lg:grid-cols-12 lg:py-20">
            {/* Left Copy & Quick Finder */}
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50/90 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-900 shadow-2xs">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Admission to Alumni · Global Scholarship Gateway
              </div>

              <h1 className="font-display mt-5 text-4xl font-semibold leading-[1.12] tracking-tight text-[#0B1F3A] sm:text-5xl">
                Empowering global scholars,{" "}
                <em className="font-normal italic text-blue-700">
                  from admission to alumni.
                </em>
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
                The official end-to-end platform connecting international
                applicants, overseas Missions, GCEC headquarters, and accredited
                universities through transparent eligibility matching and
                verified admissions.
              </p>

              {/* Embedded Quick Eligibility & Scheme Finder */}
              <HeroQuickFinder />

              {/* Secondary Direct Action Links */}
              <div className="mt-5 flex flex-wrap items-center gap-5 text-sm">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 font-semibold text-white shadow-xs hover:bg-[#14325c] transition-colors"
                >
                  Apply for 2026–27 Intake
                  <span aria-hidden="true">→</span>
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-[#0B1F3A]"
                >
                  Partner University Portal
                  <span aria-hidden="true" className="text-amber-600">
                    ↗
                  </span>
                </Link>
              </div>

              {/* Real People Avatar Trust Row */}
              <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-slate-200/80 pt-6">
                <div className="flex -space-x-2.5">
                  <Image
                    src="/images/avatar-1.jpg"
                    alt="GCEC International Scholar portrait"
                    width={38}
                    height={38}
                    className="h-9 w-9 rounded-full border-2 border-white object-cover shadow-xs"
                  />
                  <Image
                    src="/images/avatar-2.jpg"
                    alt="GCEC Postgraduate Fellow portrait"
                    width={38}
                    height={38}
                    className="h-9 w-9 rounded-full border-2 border-white object-cover shadow-xs"
                  />
                  <Image
                    src="/images/avatar-3.jpg"
                    alt="GCEC Doctoral Researcher portrait"
                    width={38}
                    height={38}
                    className="h-9 w-9 rounded-full border-2 border-white object-cover shadow-xs"
                  />
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-[#0B1F3A] text-[10px] font-bold text-amber-300 shadow-xs">
                    12k+
                  </span>
                </div>
                <div className="text-xs leading-snug text-slate-600">
                  <p className="font-bold text-[#0B1F3A]">
                    12,400+ Active Scholars &amp; Fellows Worldwide
                  </p>
                  <p className="text-slate-500">
                    Verified across 135+ Missions · Direct FRRO &amp; University
                    Integration
                  </p>
                </div>
              </div>
            </div>

            {/* Right Editorial Real-People Photography Composition */}
            <div className="relative lg:col-span-6">
              <div className="relative mx-auto max-w-lg lg:max-w-none">
                {/* Main Real Scholars Photograph */}
                <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-slate-900 shadow-2xl shadow-slate-900/15">
                  <Image
                    src="/images/hero-campus-students.jpg"
                    alt="International scholarship students collaborating together on campus"
                    width={900}
                    height={640}
                    priority
                    className="h-[370px] w-full object-cover sm:h-[430px]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/85 via-[#0B1F3A]/15 to-transparent" />

                  {/* Top-Left Verified Intake Badge */}
                  <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#0B1F3A]/80 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    2026–27 Global Cohort
                  </div>

                  {/* Bottom Photo Caption */}
                  <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-4 text-white">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">
                        Global Cultural Exchange
                      </p>
                      <p className="mt-0.5 text-sm font-semibold">
                        Scholars across Engineering, AI, Sciences &amp; Public
                        Policy
                      </p>
                    </div>
                  </div>
                </div>

                {/* Secondary Real Library Study Inset Photo (Bottom-Left Overlap) */}
                <div className=" -bottom-6 -left-5 z-10 hidden w-48 overflow-hidden rounded-2xl border-4 border-white bg-white shadow-xl sm:absolute sm:block">
                  <Image
                    src="/images/hero-scholars-main.jpg"
                    alt="University scholars researching in campus library"
                    width={360}
                    height={240}
                    className="h-28 w-full object-cover"
                  />
                  <div className="bg-white px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                      190+ Campuses
                    </p>
                    <p className="text-[11px] font-semibold text-[#0B1F3A]">
                      Department-Matched
                    </p>
                  </div>
                </div>

                {/* Floating Live A2A Dossier Verification Card (Top/Bottom-Right Overlap) */}
                <div className="mt-4 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl shadow-slate-900/10 backdrop-blur-md sm:absolute sm:-bottom-6 sm:-right-4 sm:mt-0 sm:w-72">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                      Live A2A Dossier
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                      Stage 03 / 04
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-xs font-bold text-[#0B1F3A]">
                    ID: 26-BEAI-PC-000014
                  </p>
                  <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Mission Screening</span>
                      <span className="font-semibold text-emerald-700">
                        Confirmed ✓
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Dept. of AI &amp; CS (PC)</span>
                      <span className="font-semibold text-blue-700">
                        Admitted ✓
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Diplomatic Scale & Governance Metrics Strip */}
        <section
          aria-label="GCEC Institutional Scale"
          className="bg-[#0B1F3A] text-white"
        >
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-6 py-8 md:grid-cols-4 md:divide-x md:divide-slate-700/70">
            {metrics.map((m, idx) => (
              <div key={m.label} className={idx > 0 ? "md:pl-8" : ""}>
                <p className="font-display text-2xl font-semibold text-amber-400 sm:text-3xl">
                  {m.value}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-300">
                  {m.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Featured Scholarship Schemes & Partner Providers */}
        <FeaturedScholarships />

        {/* 4. End-to-End A2A Lifecycle / Guidelines */}
        <section
          id="how-it-works"
          className="border-b border-slate-200/80 bg-white py-18 lg:py-22"
        >
          <div id="guidelines" className="mx-auto max-w-7xl px-6">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-7">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-amber-700">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Application Guidelines &amp; Workflow
                </div>
                <h2 className="font-display mt-2.5 text-3xl font-semibold leading-tight text-[#0B1F3A] sm:text-4xl">
                  One transparent pathway.{" "}
                  <em className="font-normal italic text-blue-700">
                    Four audited stages.
                  </em>
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 lg:col-span-5">
                Every dossier progresses through deterministic identifiers and
                role-isolated reviews—eliminating manual paperwork across
                embassies, ministries, and university faculties.
              </p>
            </div>

            <div className="mt-11 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {lifecycleSteps.map((step) => (
                <article
                  key={step.num}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-slate-50/50 p-6 transition-colors hover:bg-white hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="rounded-md bg-[#0B1F3A] px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
                        {step.num}
                      </span>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {step.tag}
                      </span>
                    </div>
                    <h3 className="mt-5 text-base font-bold text-[#0B1F3A]">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {step.description}
                    </p>
                  </div>
                  <div
                    className={`mt-6 h-1 w-12 rounded-full ${step.accent}`}
                  />
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Partner Universities & Stakeholder Portals (with Real Graduation Photography) */}
        <section
          id="universities"
          aria-label="Partner Universities and Portals"
          className="bg-slate-50/70 py-18 lg:py-22"
        >
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Featured Campus Graduates Photo Card */}
              <div className="relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-3xl border border-slate-200 bg-slate-900 p-8 text-white lg:col-span-5">
                <Image
                  src="/images/campus-graduates.jpg"
                  alt="Graduating international scholars celebrating together"
                  fill
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/95 via-[#0B1F3A]/55 to-transparent" />
                <div className="relative z-10">
                  <span className="inline-block rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">
                    Admission to Alumni
                  </span>
                  <h2 className="font-display mt-3 text-2xl font-semibold text-white sm:text-3xl">
                    Built for scholars and the institutions that host them.
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">
                    From first course preference to graduation and global alumni
                    chapters, every record stays unified under canonical IDs.
                  </p>
                </div>
              </div>

              {/* Right Stakeholder Split Cards */}
              <div className="grid gap-6 md:grid-cols-2 lg:col-span-7">
                {/* Students Card */}
                <div
                  id="students"
                  className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-7 shadow-2xs"
                >
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        className="h-5 w-5"
                      >
                        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                        <path d="M6 12v5c3 3 9 3 12 0v-5" />
                      </svg>
                    </div>
                    <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
                      For International Students
                    </p>
                    <h3 className="font-display mt-1.5 text-2xl font-semibold text-[#0B1F3A]">
                      Apply once. Track every milestone.
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                      Verify via email OTP, save draft applications, respond to
                      department clarifications, confirm scholarship offers, and
                      manage FRRO arrival onboarding.
                    </p>
                  </div>
                  <div className="mt-7 border-t border-slate-100 pt-4">
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 hover:text-[#0B1F3A]"
                    >
                      Enter Student Portal
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>

                {/* Partner Institutes Card */}
                <div
                  id="institutes"
                  className="flex flex-col justify-between rounded-3xl bg-[#0B1F3A] p-7 text-white shadow-sm"
                >
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/30 bg-[#132f57] text-amber-400">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        className="h-5 w-5"
                      >
                        <path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3" />
                      </svg>
                    </div>
                    <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-400">
                      For Partner Universities
                    </p>
                    <h3 className="font-display mt-1.5 text-2xl font-semibold text-white">
                      Department-isolated academic scrutiny.
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                      Manage canonical courses (PC-BEAI-26), isolate reviews by
                      academic department, issue institute-wide Acceptance IDs,
                      and coordinate ISA scholar arrivals.
                    </p>
                  </div>
                  <div className="mt-7 border-t border-slate-800 pt-4">
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 text-sm font-bold text-amber-300 hover:text-white"
                    >
                      Enter Institute Management
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Grievance Redressal Channels & FAQ Hub */}
        <section
          id="faq"
          className="border-t border-slate-200/80 bg-white py-18 lg:py-22"
        >
          <div className="mx-auto max-w-7xl px-6">
            {/* Dedicated Dual Grievance Desks matching Header Dropdown */}
            <div className="mb-14 grid gap-5 md:grid-cols-2">
              <div
                id="grievances-student"
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-6"
              >
                <div>
                  <span className="inline-block rounded-md bg-blue-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-800">
                    Grievance Redressal · Student Desk
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-[#0B1F3A]">
                    Applicant, Scholar &amp; Alumni Support
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    Raise tracked tickets regarding OTP registration, document
                    scrutiny, visa/FRRO registration, or stipend disbursement—routed
                    directly to Missions, ISAs, and Zonal Offices.
                  </p>
                </div>
                <div className="mt-5">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-[#0B1F3A]"
                  >
                    Submit Student Grievance →
                  </Link>
                </div>
              </div>

              <div
                id="grievances-university"
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-6"
              >
                <div>
                  <span className="inline-block rounded-md bg-amber-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                    Grievance Redressal · University Desk
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-[#0B1F3A]">
                    Institutional, Registrar &amp; VC Escalation
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    Dedicated priority desk for Heads of Institutions,
                    Registrars, and Indian Studies Advisers (ISAs) to coordinate
                    seat allocations, dossier clarifications, and GCEC HQ SLAs.
                  </p>
                </div>
                <div className="mt-5">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 hover:text-[#0B1F3A]"
                  >
                    Open University Escalation Desk →
                  </Link>
                </div>
              </div>
            </div>

            {/* FAQ Split Accordion */}
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-amber-700">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Frequently Asked Questions
                </div>
                <h2 className="font-display mt-2.5 text-3xl font-semibold leading-tight text-[#0B1F3A]">
                  Key details{" "}
                  <em className="font-normal italic text-blue-700">
                    worth knowing.
                  </em>
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Clear procedural standards ensure fairness for international
                  applicants, diplomatic missions, and hosting universities.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border-y border-slate-200 lg:col-span-7">
                {faqs.map((item) => (
                  <details
                    key={item.q}
                    open={item.defaultOpen}
                    className="group py-5"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-[#0B1F3A]">
                      <span>{item.q}</span>
                      <span className="text-amber-600 transition-transform group-open:rotate-180">
                        ▾
                      </span>
                    </summary>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">
                      {item.a}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 7. Executive Closing CTA Banner */}
        <section className="mx-auto max-w-7xl px-6 pb-16">
          <div className="relative overflow-hidden rounded-3xl bg-[#0B1F3A] px-8 py-10 text-white shadow-xl shadow-slate-900/10 sm:px-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border border-amber-400/20"
            />
            <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-400">
                  2026–27 Academic Admissions Window
                </p>
                <h2 className="font-display mt-1.5 text-2xl font-semibold text-white sm:text-3xl">
                  Begin your verified scholarship journey today.
                </h2>
                <p className="mt-1.5 max-w-xl text-sm text-slate-300">
                  Register as an international applicant or sign in as an
                  accredited partner institution.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-xs hover:bg-amber-400 transition-colors"
                >
                  Sign Up / Login →
                </Link>
                <a
                  href="#scholarships"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800/60 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  Browse Schemes
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 8. Official Multi-Column Footer */}
      <footer className="border-t border-slate-200 bg-slate-950 text-slate-300">
        <div className="mx-auto max-w-7xl px-6 py-12">
          <div className="grid gap-8 md:grid-cols-12">
            <div className="md:col-span-5">
              <GcecLogo variant="dark" />
              <p className="mt-4 max-w-sm text-xs leading-relaxed text-slate-400">
                Global Cultural Exchange Council (GCEC), functioning under the
                Ministry of External Affairs, manages end-to-end foreign-student
                scholarships from initial Mission screening to alumni engagement.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Scholarships
                </h3>
                <ul className="mt-3 space-y-2 text-xs text-slate-400">
                  <li>
                    <a href="#scholarships" className="hover:text-white">
                      Active Schemes
                    </a>
                  </li>
                  <li>
                    <a href="#guidelines" className="hover:text-white">
                      Eligibility &amp; Guidelines
                    </a>
                  </li>
                  <li>
                    <a href="#how-it-works" className="hover:text-white">
                      A2A Process Stages
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Partners
                </h3>
                <ul className="mt-3 space-y-2 text-xs text-slate-400">
                  <li>
                    <a
                      href="#scholarship-providers"
                      className="hover:text-white"
                    >
                      Scholarship Providers
                    </a>
                  </li>
                  <li>
                    <a href="#universities" className="hover:text-white">
                      Partner Universities
                    </a>
                  </li>
                  <li>
                    <Link href="/login" className="hover:text-white">
                      Institute Portal
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Grievances &amp; Access
                </h3>
                <ul className="mt-3 space-y-2 text-xs text-slate-400">
                  <li>
                    <a href="#grievances-student" className="hover:text-white">
                      Student Redressal
                    </a>
                  </li>
                  <li>
                    <a
                      href="#grievances-university"
                      className="hover:text-white"
                    >
                      University Escalation
                    </a>
                  </li>
                  <li>
                    <Link href="/a2a-admin/login" className="hover:text-white">
                      A2A Official Login
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-800/80 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
            <p>
              © 2026 Global Cultural Exchange Council (GCEC). All rights
              reserved.
            </p>
            <p>GIGW, DBIM &amp; DPDP Act Compliant · Security Hardened</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
