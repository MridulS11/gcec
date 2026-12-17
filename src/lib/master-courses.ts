import { asc } from "drizzle-orm";
import { db } from "@/db";
import { masterCourses } from "@/db/schema";

const DEFAULT_MASTER_COURSES = [
  {
    code: "BTECH",
    name: "Bachelor of Technology (B.Tech)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BE",
    name: "Bachelor of Engineering (B.E.)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BSCCHM",
    name: "Bachelor of Science in Chemistry (B.Sc Chemistry)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BSCPHY",
    name: "Bachelor of Science in Physics (B.Sc Physics)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BSCCS",
    name: "Bachelor of Science in Computer Science (B.Sc CS)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BSCMTH",
    name: "Bachelor of Science in Mathematics (B.Sc Mathematics)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BAECO",
    name: "Bachelor of Arts in Economics (B.A Economics)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BBA",
    name: "Bachelor of Business Administration (BBA)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BCOM",
    name: "Bachelor of Commerce (B.Com)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BARCH",
    name: "Bachelor of Architecture (B.Arch)",
    level: "UNDERGRADUATE",
  },
  {
    code: "BPHARM",
    name: "Bachelor of Pharmacy (B.Pharm)",
    level: "UNDERGRADUATE",
  },
  {
    code: "LLB",
    name: "Bachelor of Laws (LL.B)",
    level: "UNDERGRADUATE",
  },
  {
    code: "MBBS",
    name: "Bachelor of Medicine & Bachelor of Surgery (MBBS)",
    level: "UNDERGRADUATE",
  },
  {
    code: "MTECH",
    name: "Master of Technology (M.Tech)",
    level: "POSTGRADUATE",
  },
  {
    code: "MSCS",
    name: "Master of Science in Computer Science (M.S. CS)",
    level: "POSTGRADUATE",
  },
  {
    code: "MBA",
    name: "Master of Business Administration (MBA)",
    level: "POSTGRADUATE",
  },
];

export async function ensureMasterCourses() {
  const existing = await db
    .select()
    .from(masterCourses)
    .orderBy(asc(masterCourses.name));

  if (existing.length > 0) return existing;

  await db
    .insert(masterCourses)
    .values(DEFAULT_MASTER_COURSES)
    .onConflictDoNothing();

  return db.select().from(masterCourses).orderBy(asc(masterCourses.name));
}

const SPEC_STOP_WORDS = new Set(["OF", "THE", "AND", "IN", "FOR", "WITH"]);

export function buildSpecializationSuffix(specializationName: string): string {
  const words = specializationName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !SPEC_STOP_WORDS.has(w));

  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join("")
      .slice(0, 4);
  }
  const single =
    words[0] ||
    specializationName.toUpperCase().replace(/[^A-Z0-9]/g, "") ||
    "SP";
  return single.slice(0, 3);
}

export function deriveCourseCodeAndTitle(
  masterCourse: { code: string; name: string },
  hasSpecialization: boolean,
  specializationName?: string | null,
): { courseCode: string; title: string; specializationName: string | null } {
  const baseCode = masterCourse.code.trim().toUpperCase();
  const cleanSpec = specializationName?.trim() || "";

  if (hasSpecialization && cleanSpec.length > 0) {
    const suffix = buildSpecializationSuffix(cleanSpec);
    const combinedCode = `${baseCode}${suffix}`.slice(0, 12);
    return {
      courseCode: combinedCode,
      title: `${masterCourse.name} — ${cleanSpec}`,
      specializationName: cleanSpec,
    };
  }

  return {
    courseCode: baseCode.slice(0, 12),
    title: masterCourse.name,
    specializationName: null,
  };
}
