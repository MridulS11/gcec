import { CouncilSeal } from "@/components/CouncilSeal";
import { PaperPlane } from "@/components/PaperPlane";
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
  },
  {
    num: "02",
    tag: "Diplomatic Review",
    title: "Overseas Mission Screening",
    description:
      "Country-scoped Missions verify academic records, confirm nomination, record scholar acceptance, and forward dossiers to GCEC Headquarters.",
  },
  {
    num: "03",
    tag: "Academic Scrutiny",
    title: "Department-Level Admission",
    description:
      "University HODs evaluate course fit (e.g., PC-BEAI-26) in isolated department queues, while Vice-Chancellors issue institute-wide Acceptance IDs.",
  },
  {
    num: "04",
    tag: "Arrival to Alumni",
    title: "FRRO Onboarding & Alumni Network",
    description:
      "Record visa, travel, FRRO registration, and Zonal check-in on arrival, transitioning seamlessly into the global GCEC Alumni directory upon graduation.",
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

      <main id="main-content" tabIndex={-1} className="flex-1">
        {/* 1. Opening */}
        <section className="relative overflow-hidden bg-brand text-white">
          <svg aria-hidden="true" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" className="pointer-events-none absolute inset-0 h-full w-full text-white/10">
            <path className="ui-flight-trail" d="M-20 520C220 330 430 380 640 250S1010 40 1220 110" strokeDasharray="4 6" strokeWidth="2" />
            <circle cx="1040" cy="640" r="380" />
            <ellipse cx="1040" cy="640" rx="200" ry="380" />
            <path d="M660 640h760M720 450h640" />
          </svg>
          <div className="relative mx-auto grid max-w-7xl gap-x-12 gap-y-10 px-6 pb-24 pt-10 lg:grid-cols-12 lg:items-center lg:pt-[min(3rem,4vh)]">
            <div className="ui-rise lg:col-span-6">
              <h1 className="font-display text-[clamp(2.25rem,min(4.6vw,8vh),3.75rem)] font-semibold leading-[1.08] text-white">
                Empowering global scholars, from admission to alumni.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/80">
                The official end-to-end platform connecting international
                applicants, overseas Missions, GCEC headquarters, and accredited
                universities through transparent eligibility matching and
                verified admissions.
              </p>
              <p className="mt-7 flex flex-col items-stretch gap-4 text-center sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6 sm:text-left">
                <Link href="/login" className="rounded-sm bg-amber-300 px-5 py-3 text-base font-semibold text-shell hover:bg-amber-200">
                  Apply for 2026–27 Intake
                </Link>
                <Link href="/login" className="font-semibold text-white underline decoration-1 underline-offset-4 hover:decoration-2">
                  Partner University Portal
                </Link>
              </p>
            </div>

            <div className="relative h-[300px] sm:h-[clamp(320px,58vh,470px)] lg:col-span-6">
              <div className="ui-slideshow contents">
              <div className="ui-photo absolute left-0 top-0 h-[92%] w-[90%]">
                {[
                  ["/images/hero-campus-students.jpg", "International students working together around a laptop"],
                  ["/images/hero-slide-3.jpg", "Students attending a lecture in a seminar room"],
                  ["/images/campus-graduates.jpg", "Graduates throwing their caps into the air"],
                ].map(([src, alt], i) => (
                  <Image
                    key={src}
                    src={src}
                    alt={alt}
                    fill
                    priority={i === 0}
                    sizes="(min-width: 1024px) 540px, 90vw"
                    className="ui-slide object-cover"
                  />
                ))}
              </div>
              <div className="ui-photo ui-photo-inset absolute -bottom-[5%] right-0 h-[40.5%] w-[42.3%] border-[6px] border-brand">
                {[
                  ["/images/hero-slide-2.jpg", "University scholars researching together in the campus library"],
                  ["/images/campus-building-inset.jpg", "A university building behind a green lawn"],
                  ["/images/hero-slide-4.jpg", "Students working on laptops around a shared table"],
                ].map(([src, alt]) => (
                  <Image
                    key={src}
                    src={src}
                    alt={alt}
                    fill
                    sizes="(min-width: 1024px) 290px, 47vw"
                    className="ui-slide object-cover"
                  />
                ))}
              </div>
              </div>
              <CouncilSeal className="absolute -top-4 right-0 h-28 w-28 sm:h-32 sm:w-32" />
            </div>
          </div>
        </section>

        <div className="relative z-10 mx-auto -mt-12 max-w-5xl px-6">
          <HeroQuickFinder />
        </div>

        {/* 2. Key facts */}
        <section aria-label="GCEC Institutional Scale" className="mx-auto grid max-w-7xl gap-x-16 gap-y-8 px-6 py-16 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="font-display text-3xl font-semibold leading-tight text-slate-900 sm:text-4xl">The council at a glance</h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              12,400+ Active Scholars &amp; Fellows Worldwide. Verified across
              135+ Missions, with direct FRRO &amp; University Integration.
            </p>
          </div>
          <dl className="border-t-2 border-brand lg:col-span-7">
            {metrics.map((m) => (
              <div key={m.label} className="flex items-baseline justify-between gap-6 border-b border-slate-200 py-3.5">
                <dt className="text-base text-slate-700">{m.label}</dt>
                <dd className="font-display text-xl font-semibold tabular-nums text-slate-900">{m.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* 3. Featured Scholarship Schemes & Partner Providers */}
        <FeaturedScholarships />

        {/* 4. Pathway */}
        <section id="how-it-works" className="bg-slate-50 py-20">
          <div id="guidelines" className="mx-auto grid max-w-7xl gap-x-16 gap-y-10 px-6 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-28">
                <h2 className="font-display text-3xl font-semibold leading-tight text-slate-900 sm:text-4xl">One transparent pathway. Four audited stages.</h2>
                <p className="mt-4 text-base leading-relaxed text-slate-600">
                  Every dossier progresses through deterministic identifiers and
                  role-isolated reviews—eliminating manual paperwork across
                  embassies, ministries, and university faculties.
                </p>
              </div>
            </div>
            <ol className="lg:col-span-8">
              {lifecycleSteps.map((step) => (
                <li key={step.num} className="grid grid-cols-[3rem_1fr] gap-x-4 border-t border-slate-300 py-7 sm:grid-cols-[4rem_1fr_11rem]">
                  <span className="font-display text-3xl text-blue-700">{Number(step.num)}</span>
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-slate-900">{step.title}</h3>
                    <p className="mt-2 max-w-xl text-base leading-relaxed text-slate-600">{step.description}</p>
                  </div>
                  <p className="col-start-2 mt-2 text-sm text-slate-500 sm:col-start-3 sm:mt-1 sm:text-right">{step.tag}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 5. Students and institutes */}
        <section id="universities" aria-label="Partner Universities and Portals" className="mx-auto max-w-7xl px-6 py-20">
          <div className="grid gap-x-16 gap-y-10 lg:grid-cols-12 lg:items-start">
            <figure className="lg:col-span-5">
              <div className="relative aspect-[4/5]">
                <Image
                  src="/images/campus-graduates.jpg"
                  alt="Graduating international scholars celebrating together"
                  fill
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="object-cover"
                />
              </div>
              <figcaption className="mt-3 text-sm text-slate-500">
                From first course preference to graduation and global alumni
                chapters, every record stays unified under canonical IDs.
              </figcaption>
            </figure>
            <div className="lg:col-span-7">
              <h2 className="font-display text-3xl font-semibold leading-tight text-slate-900 sm:text-4xl">Built for scholars and the institutions that host them.</h2>
              <div id="students" className="mt-10 border-t-2 border-brand pt-6">
                <h3 className="font-display text-2xl font-semibold text-slate-900">For International Students</h3>
                <p className="mt-2 max-w-xl text-base leading-relaxed text-slate-600">
                  Apply once and track every milestone. Verify via email OTP,
                  save draft applications, respond to department
                  clarifications, confirm scholarship offers, and manage FRRO
                  arrival onboarding.
                </p>
                <p className="mt-4">
                  <Link href="/login" className="font-semibold text-blue-700 underline decoration-1 underline-offset-4 hover:decoration-2">Enter Student Portal</Link>
                </p>
              </div>
              <div id="institutes" className="mt-10 border-t-2 border-brand pt-6">
                <h3 className="font-display text-2xl font-semibold text-slate-900">For Partner Universities</h3>
                <p className="mt-2 max-w-xl text-base leading-relaxed text-slate-600">
                  Department-isolated academic scrutiny. Manage canonical
                  courses (PC-BEAI-26), isolate reviews by academic department,
                  issue institute-wide Acceptance IDs, and coordinate ISA
                  scholar arrivals.
                </p>
                <p className="mt-4">
                  <Link href="/login" className="font-semibold text-blue-700 underline decoration-1 underline-offset-4 hover:decoration-2">Enter Institute Management</Link>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Grievances and FAQ */}
        <section id="faq" className="border-t border-slate-200 py-20">
          <div className="mx-auto max-w-7xl px-6">
            <h2 className="font-display text-3xl font-semibold leading-tight text-slate-900 sm:text-4xl">Grievance redressal</h2>
            <div className="mb-20 mt-8 grid gap-x-16 gap-y-10 md:grid-cols-2">
              <div id="grievances-student" className="border-t-2 border-brand pt-5">
                <h3 className="font-display text-xl font-semibold text-slate-900">Applicant, Scholar &amp; Alumni Support</h3>
                <p className="mt-2 text-base leading-relaxed text-slate-600">
                  Raise tracked tickets regarding OTP registration, document
                  scrutiny, visa/FRRO registration, or stipend
                  disbursement—routed directly to Missions, ISAs, and Zonal
                  Offices.
                </p>
                <p className="mt-4">
                  <Link href="/login" className="font-semibold text-blue-700 underline decoration-1 underline-offset-4 hover:decoration-2">Submit Student Grievance</Link>
                </p>
              </div>
              <div id="grievances-university" className="border-t-2 border-brand pt-5">
                <h3 className="font-display text-xl font-semibold text-slate-900">Institutional, Registrar &amp; VC Escalation</h3>
                <p className="mt-2 text-base leading-relaxed text-slate-600">
                  Dedicated priority desk for Heads of Institutions,
                  Registrars, and Indian Studies Advisers (ISAs) to coordinate
                  seat allocations, dossier clarifications, and GCEC HQ SLAs.
                </p>
                <p className="mt-4">
                  <Link href="/login" className="font-semibold text-blue-700 underline decoration-1 underline-offset-4 hover:decoration-2">Open University Escalation Desk</Link>
                </p>
              </div>
            </div>

            {/* FAQ Split Accordion */}
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <h2 className="font-display text-3xl font-bold leading-tight text-brand">
                  Key details worth knowing.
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
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-brand hover:text-blue-700">
                      <span>{item.q}</span>
                      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5 shrink-0 text-amber-600 transition-transform duration-300 group-open:rotate-180">
                        <path d="M5 8l5 5 5-5" />
                      </svg>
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

        {/* 7. Closing */}
        <section className="bg-brand text-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-8 px-6 py-16 md:flex-row md:items-end md:justify-between">
            <div>
              <PaperPlane className="mb-3 w-40 text-white/70" />
              <h2 className="font-display text-3xl font-semibold text-white sm:text-4xl">
                Begin your verified scholarship journey today.
              </h2>
              <p className="mt-3 max-w-xl text-base text-white/80">
                The 2026–27 Academic Admissions Window is open. Register as an
                international applicant or sign in as an accredited partner
                institution.
              </p>
            </div>
            <p className="flex shrink-0 flex-wrap items-center gap-6">
              <Link href="/login" className="rounded-sm border border-white bg-transparent px-5 py-3 font-semibold text-white hover:bg-white/10">
                Sign Up / Login
              </Link>
              <a href="#scholarships" className="font-semibold text-white underline underline-offset-4">
                Browse Schemes
              </a>
            </p>
          </div>
        </section>
      </main>

      {/* 8. Official Multi-Column Footer */}
      <footer className="bg-canvas text-slate-300">
        <div className="mx-auto max-w-7xl px-6 py-12">
          <div className="grid gap-8 md:grid-cols-12">
            <div className="md:col-span-5">
              <GcecLogo variant="dark" />
              <p className="mt-4 max-w-sm text-xs leading-relaxed text-white/70">
                Global Cultural Exchange Council (GCEC), functioning under the
                Ministry of External Affairs, manages end-to-end foreign-student
                scholarships from initial Mission screening to alumni engagement.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
              <div>
                <h3 className="text-xs font-bold text-amber-400">
                  Scholarships
                </h3>
                <ul className="mt-3 space-y-2 text-xs text-white/70">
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
                <h3 className="text-xs font-bold text-amber-400">
                  Partners
                </h3>
                <ul className="mt-3 space-y-2 text-xs text-white/70">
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
                <h3 className="text-xs font-bold text-amber-400">
                  Grievances &amp; Access
                </h3>
                <ul className="mt-3 space-y-2 text-xs text-white/70">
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
                  <li>
                    <Link href="/sitemap" className="hover:text-white">
                      Sitemap
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-800/80 pt-6 text-xs text-white/70 sm:flex-row sm:items-center">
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
