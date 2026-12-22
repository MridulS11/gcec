"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const SLIDES = [
  {
    src: "/images/hero-campus-students.jpg",
    alt: "International scholarship students collaborating together on campus",
  },
  {
    src: "/images/hero-slide-2.jpg",
    alt: "University scholars researching together in the campus library",
  },
  {
    src: "/images/hero-slide-3.jpg",
    alt: "Academic seminar and lecture session at a partner university",
  },
  {
    src: "/images/hero-slide-4.jpg",
    alt: "Engineering and computer science scholars working on laptops",
  },
];

const INSET_SLIDES = [
  {
    src: "/images/campus-building-inset.jpg",
    alt: "Partner university campus quad",
    kicker: "190+ Campuses",
    label: "Department-Matched",
  },
  {
    src: "/images/campus-graduates.jpg",
    alt: "Graduating international scholars",
    kicker: "Global Alumni",
    label: "Admission to Alumni",
  },
  {
    src: "/images/hero-slide-4.jpg",
    alt: "Scholars collaborating on campus",
    kicker: "STEM & Research",
    label: "Verified Dossiers",
  },
  {
    src: "/images/hero-slide-2.jpg",
    alt: "University library research",
    kicker: "135+ Missions",
    label: "Direct Screening",
  },
];

export function HeroSlideshow() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative mx-auto max-w-lg lg:max-w-none">
      {/* Main Sliding Image Container */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-slate-900 shadow-2xl shadow-slate-900/15">
        {/* Sliding Track */}
        <div
          className="flex transition-transform duration-700 ease-in-out"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {SLIDES.map((slide, idx) => (
            <div key={slide.src} className="relative min-w-full">
              <Image
                src={slide.src}
                alt={slide.alt}
                width={1000}
                height={700}
                priority={idx === 0}
                className="h-[280px] w-full object-cover sm:h-[380px] lg:h-[430px]"
              />
            </div>
          ))}
        </div>

        {/* Top Legibility Gradient */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#0B1F3A]/85 via-[#0B1F3A]/35 to-transparent"
        />

        {/* Top Caption (replaces the former 2026–27 cohort bar) */}
        <div className="absolute left-5 right-5 top-5 z-10 text-white">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">
            Global Cultural Exchange
          </p>
          <p className="mt-0.5 text-sm font-semibold">
            Scholars across Engineering, AI, Sciences &amp; Public Policy
          </p>
        </div>

        {/* Subtle Slide Indicators (Bottom-Left) */}
        <div className="absolute bottom-4 left-5 z-10 flex items-center gap-1.5">
          {SLIDES.map((slide, idx) => (
            <button
              key={slide.src}
              type="button"
              aria-label={`Go to slide ${idx + 1}`}
              onClick={() => setActiveIndex(idx)}
              className={`h-1.5 rounded-full transition-all ${
                activeIndex === idx
                  ? "w-6 bg-amber-400"
                  : "w-1.5 bg-white/60 hover:bg-white"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Inset Box moved from Bottom-Left to Bottom-Right Edge — rotates with main slideshow */}
      <div className="mt-4 w-48 overflow-hidden rounded-2xl border-4 border-white bg-white shadow-xl sm:absolute sm:-bottom-6 sm:-right-4 sm:z-20 sm:mt-0">
        <div className="relative h-28 w-full overflow-hidden">
          <div
            className="flex h-full transition-transform duration-700 ease-in-out"
            style={{ transform: `translateX(-${activeIndex * 100}%)` }}
          >
            {INSET_SLIDES.map((inset) => (
              <div key={inset.src} className="relative h-full min-w-full">
                <Image
                  src={inset.src}
                  alt={inset.alt}
                  width={360}
                  height={240}
                  className="h-28 w-full object-cover"
                />
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white px-3 py-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
            {INSET_SLIDES[activeIndex].kicker}
          </p>
          <p className="text-[11px] font-semibold text-[#0B1F3A]">
            {INSET_SLIDES[activeIndex].label}
          </p>
        </div>
      </div>
    </div>
  );
}
