import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

const steps = [
  {
    num: "01",
    title: "Share your starting point",
    description:
      "Tell us about your education, goals, and preferences so we can understand what matters to you.",
    barClass: "bg-blue-300",
  },
  {
    num: "02",
    title: "We verify and review",
    description:
      "Your details are checked by Missions and considered against the eligibility guidance provided by institutes.",
    barClass: "bg-blue-700",
  },
  {
    num: "03",
    title: "Meet the right institute",
    description:
      "When there is a fit, we connect your verified profile with an institute to confirm admission and scholarship.",
    barClass: "bg-blue-950",
  },
];

const faqs = [
  {
    q: "Does GCEC A2A provide scholarships directly?",
    a: "GCEC administers scholarship schemes under the Ministry of External Affairs, screens applicant profiles through overseas Missions, and connects verified scholars with participating universities that confirm admission.",
    defaultOpen: true,
  },
  {
    q: "How do you decide if a student may be eligible?",
    a: "Eligibility is evaluated against the published criteria for each scholarship scheme as well as the academic prerequisites set by the respective university department.",
    defaultOpen: false,
  },
  {
    q: "Does a profile review guarantee a scholarship?",
    a: "No. Initial screening is a starting point; final admission and scholarship confirmation depend on university scrutiny and seat availability.",
    defaultOpen: false,
  },
  {
    q: "How are student and university grievances handled?",
    a: "Registered students, ISAs, university heads, Missions, and Zonal offices have dedicated grievance dashboards with category routing and resolution tracking.",
    defaultOpen: false,
  },
];

export default function Home() {
  return (
    <div id="top" className="min-h-screen flex flex-col bg-white text-slate-900">
      <SiteHeader />

      <main className="flex-1">
        {/* 1. Hero Section */}
        <section className="relative overflow-hidden bg-white">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-12 lg:py-20">
            {/* Left Copy */}
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">
                <span className="h-2 w-2 rounded-full bg-blue-700" />
                Scholarship Guidance, Made Personal
              </div>

              <h1
                className="mt-5 text-4xl font-semibold leading-[1.1] tracking-tight text-slate-950 sm:text-5xl"
                style={{ fontFamily: "var(--font-fraunces), Georgia, serif" }}
              >
                A better match can change{" "}
                <em className="font-normal italic text-blue-700">everything.</em>
              </h1>

              <p className="mt-5 text-base leading-relaxed text-slate-600">
                We help international students make sense of scholarship
                eligibility, then connect verified profiles with partner
                universities where their goals and qualifications fit.
              </p>

              <div className="mt-8 flex flex-col items-start gap-3">
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2.5 rounded-full bg-blue-700 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-blue-800 transition-colors"
                >
                  See how matching works
                  <span aria-hidden="true">→</span>
                </a>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-800 hover:text-blue-950"
                >
                  I represent an institute
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>

              <div className="mt-8 flex items-center gap-2.5 text-xs font-medium text-slate-500">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                  ✓
                </span>
                Eligibility first · Profiles reviewed · Clear next steps
              </div>
            </div>

            {/* Right Illustrative Journey Card */}
            <div
              aria-label="Illustrative scholarship matching journey"
              className="relative flex items-center justify-center py-6 lg:col-span-7"
            >
              {/* Decorative concentric blue rings */}
              <div className="pointer-events-none absolute h-[420px] w-[420px] rounded-full border border-blue-100" />
              <div className="pointer-events-none absolute h-[320px] w-[320px] rounded-full border border-blue-100/80" />

              {/* Floating Top-Right Note */}
              <div className="absolute right-2 top-2 z-10 hidden items-center gap-3 rounded-2xl border border-blue-100 bg-white px-4 py-3 shadow-md sm:flex">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-xs font-bold text-white">
                  ✓
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Reviewed with care
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Every profile has a story
                  </p>
                </div>
              </div>

              {/* Central Sample Pathway Card */}
              <div className="relative z-0 w-full max-w-[410px] rounded-3xl border border-blue-100 bg-white p-6 shadow-lg shadow-blue-950/5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-700">
                    ✦ SAMPLE PATHWAY
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                    Example
                  </span>
                </div>

                <div className="mt-5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-sm font-bold text-blue-700">
                      🎓
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Undergraduate applicant
                      </p>
                      <p className="text-xs text-slate-500">
                        Profile review in progress
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-blue-700">
                    02 / 03
                  </span>
                </div>

                <hr className="my-4 border-blue-50" />

                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Potential Study Area
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900">
                      Computer Science &amp; AI
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-xs font-bold text-blue-700">
                    🏛
                  </div>
                </div>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center gap-2.5 text-xs text-slate-700">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700">
                      ✓
                    </span>
                    Academic profile — <strong className="font-semibold">Reviewed</strong>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-slate-700">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-600">
                      ✓
                    </span>
                    Institute criteria — <strong className="font-semibold">In review</strong>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between rounded-2xl border border-blue-100 bg-blue-50/80 p-3.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-xs font-bold text-blue-700 shadow-xs">
                      ↘
                    </span>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                        The Next Step
                      </p>
                      <p className="text-xs font-bold text-slate-900">
                        A conversation with the institute
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-blue-700">→</span>
                </div>

                <p className="mt-4 text-center text-[11px] text-slate-400">
                  Illustrative journey · Each institute sets its own criteria.
                </p>
              </div>

              {/* Floating Bottom-Left Note */}
              <div className="absolute bottom-2 left-2 z-10 hidden items-center gap-3 rounded-2xl border border-blue-100 bg-white px-4 py-3 shadow-md sm:flex">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold text-blue-700">
                  🏛
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Student meets institute
                  </p>
                  <p className="text-[11px] text-slate-500">
                    A connection built around fit
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Bridge Strip */}
        <section
          id="scholarships"
          aria-label="How A2A helps"
          className="border-y border-blue-100 bg-blue-50/60"
        >
          <div
            id="scholarship-providers"
            className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-6 md:flex-row md:items-center"
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-blue-700">
                The Bridge Between
              </p>
              <p
                className="mt-0.5 text-lg font-semibold text-slate-900"
                style={{ fontFamily: "var(--font-fraunces), Georgia, serif" }}
              >
                Student potential ↔ institutional opportunity
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs font-semibold text-slate-700">
              <span className="inline-flex items-center gap-2">
                <span className="font-mono text-blue-700">01</span> Thoughtful
                verification
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="font-mono text-blue-700">02</span>{" "}
                Eligibility-led matching
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="font-mono text-blue-700">03</span> A direct
                connection
              </span>
            </div>
          </div>
        </section>

        {/* 3. Process / How It Works Section */}
        <section id="how-it-works" className="bg-white py-16 lg:py-20">
          <div id="guidelines" className="mx-auto max-w-6xl px-6">
            <div className="grid gap-6 md:grid-cols-12 md:items-end">
              <div className="md:col-span-7">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">
                  <span className="h-2 w-2 rounded-full bg-blue-700" />
                  Simple By Design
                </div>
                <h2
                  className="mt-3 text-3xl font-semibold leading-tight text-slate-950"
                  style={{ fontFamily: "var(--font-fraunces), Georgia, serif" }}
                >
                  A thoughtful process.{" "}
                  <em className="font-normal italic text-blue-700">
                    A more relevant next step.
                  </em>
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 md:col-span-5">
                Scholarship decisions can feel complicated. We make the path
                easier to understand, one considered step at a time.
              </p>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {steps.map((step) => (
                <article
                  key={step.num}
                  className="flex flex-col justify-between rounded-2xl border border-blue-100 bg-white p-6 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-blue-700">
                        {step.num}
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold text-blue-700">
                        ✓
                      </span>
                    </div>
                    <h3 className="mt-5 text-base font-bold text-slate-900">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {step.description}
                    </p>
                  </div>
                  <div className={`mt-6 h-1 w-10 rounded-full ${step.barClass}`} />
                </article>
              ))}
            </div>

            <p className="mt-8 flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-blue-200 text-[10px] font-bold text-blue-700">
                ?
              </span>
              A match is a starting point, not a guarantee of an award. Each
              institute makes its own scholarship decisions.
            </p>
          </div>
        </section>

        {/* 4. Audience Split Cards Section */}
        <section
          id="universities"
          aria-label="Who A2A serves"
          className="mx-auto max-w-6xl px-6 pb-16"
        >
          <div className="grid gap-5 md:grid-cols-2">
            {/* Student Card */}
            <div
              id="students"
              className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-blue-100 bg-blue-50 p-8"
            >
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-base text-blue-700 shadow-xs">
                  🎓
                </div>
                <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.15em] text-blue-700">
                  For Students
                </p>
                <h2
                  className="mt-2 text-2xl font-semibold text-slate-950"
                  style={{ fontFamily: "var(--font-fraunces), Georgia, serif" }}
                >
                  Your goals deserve a fair look.
                </h2>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600">
                  Understand where you may be eligible, get your profile
                  reviewed, and take a clearer next step toward the right
                  institute.
                </p>
              </div>
              <div className="mt-8">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-blue-800 hover:text-blue-950"
                >
                  Explore the student journey →
                </Link>
              </div>
            </div>

            {/* Institute Card */}
            <div
              id="institutes"
              className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-blue-950 p-8 text-white"
            >
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-900 text-base text-blue-200">
                  🏛
                </div>
                <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.15em] text-blue-300">
                  For Institutes
                </p>
                <h2
                  className="mt-2 text-2xl font-semibold text-white"
                  style={{ fontFamily: "var(--font-fraunces), Georgia, serif" }}
                >
                  Meet students who fit your mission.
                </h2>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-blue-100/80">
                  Share your scholarship criteria and connect with students
                  whose verified profiles align with the opportunities you
                  offer.
                </p>
              </div>
              <div className="mt-8">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-blue-200 hover:text-white"
                >
                  How institute matching works →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 5. FAQ Section */}
        <section
          id="faq"
          className="border-t border-blue-100 bg-white py-16 lg:py-20"
        >
          <div
            id="grievances-student"
            className="mx-auto grid max-w-6xl gap-10 px-6 lg:grid-cols-12"
          >
            <div id="grievances-university" className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">
                <span className="h-2 w-2 rounded-full bg-blue-700" />
                Good To Know
              </div>
              <h2
                className="mt-3 text-3xl font-semibold leading-tight text-slate-950"
                style={{ fontFamily: "var(--font-fraunces), Georgia, serif" }}
              >
                A few things{" "}
                <em className="font-normal italic text-blue-700">
                  worth knowing.
                </em>
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Clear expectations help everyone find the right way forward.
              </p>
            </div>

            <div className="divide-y divide-blue-100 border-y border-blue-100 lg:col-span-7">
              {faqs.map((item) => (
                <details
                  key={item.q}
                  open={item.defaultOpen}
                  className="group py-5"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-slate-900">
                    <span>{item.q}</span>
                    <span className="text-blue-700 transition-transform group-open:rotate-180">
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
        </section>

        {/* 6. Closing CTA Banner */}
        <section className="mx-auto max-w-6xl px-6 pb-16">
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-blue-800 px-8 py-8 text-white md:flex-row md:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-700 text-lg text-white">
                🏛
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-blue-200">
                  Your Next Chapter Starts With A Conversation
                </p>
                <h2
                  className="mt-1 text-2xl font-semibold text-white"
                  style={{ fontFamily: "var(--font-fraunces), Georgia, serif" }}
                >
                  Let&apos;s find a path that fits.
                </h2>
              </div>
            </div>

            <a
              href="#how-it-works"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-blue-900 hover:bg-blue-50 transition-colors"
            >
              Explore the process ↗
            </a>
          </div>
        </section>
      </main>

      {/* 7. Site Footer */}
      <footer className="border-t border-blue-100 bg-blue-50/40">
        <div className="mx-auto max-w-6xl px-6 py-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <a href="#top" className="text-sm font-bold text-slate-900">
              GCEC · A2A Scholarship Portal
            </a>
            <p className="text-xs text-slate-500">
              Making the connection between potential and opportunity.
            </p>
          </div>
          <div className="mt-6 flex flex-col items-start justify-between gap-4 border-t border-blue-100 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-5 font-medium text-slate-600">
              <a href="#students" className="hover:text-blue-700">
                Students
              </a>
              <a href="#institutes" className="hover:text-blue-700">
                Institutes
              </a>
              <a href="#how-it-works" className="hover:text-blue-700">
                How it works
              </a>
              <a href="#faq" className="hover:text-blue-700">
                FAQs
              </a>
            </div>
            <p>© 2026 Global Cultural Exchange Council (GCEC). All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
