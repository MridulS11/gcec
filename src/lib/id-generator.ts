/**
 * Canonical ID formatting helpers for the A2A Portal.
 *
 * 1. Institute ID:  <INST>-<CC><SS><CITY>-<YY>   -> PC-USCASA-26
 * 2. Course ID:     <INST>-<COURSE>-<YY>           -> PC-BEAI-26
 * 3. Applicant ID:  <YY>-<CourseCode>-<Seq6>       -> 26-BEAI-000001
 * 4. Acceptance ID: <YY>-<CourseCode>-<Ins>-<Seq6> -> 26-BEAI-PC-000001
 */

function padSequence(seq: number, minDigits = 6): string {
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error(`Sequence number must be a positive integer, got: ${seq}`);
  }
  return String(seq).padStart(minDigits, "0");
}

function twoDigitYear(year: number): string {
  return String(year % 100).padStart(2, "0");
}

const STOP_WORDS = new Set(["OF", "THE", "AND", "IN", "FOR", "AT", "ON"]);

/**
 * Generates an uppercase institute short tag (maximum 4 letters) from the institute name.
 * e.g., "Princeton College" -> "PC", "Delhi Institute of Technology" -> "DIT"
 */
export function generateInstituteShortTag(name: string): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w));

  if (words.length >= 2) {
    const initials = words.map((w) => w[0]).join("");
    return initials.slice(0, 4);
  }

  const single = (words[0] || name.toUpperCase().replace(/[^A-Z]/g, "") || "INST");
  return single.slice(0, 4);
}

export function formatInstituteId(params: {
  instituteTag: string;
  countryCode: string;
  stateCode: string;
  cityCode: string;
  year: number;
}): string {
  const inst = params.instituteTag.trim().toUpperCase();
  const loc = `${params.countryCode}${params.stateCode}${params.cityCode}`.trim().toUpperCase();
  return `${inst}-${loc}-${twoDigitYear(params.year)}`;
}

export function formatCourseId(params: {
  instituteTag: string;
  courseCode: string;
  year: number;
}): string {
  const inst = params.instituteTag.trim().toUpperCase();
  const course = params.courseCode.trim().toUpperCase();
  return `${inst}-${course}-${twoDigitYear(params.year)}`;
}

export function formatApplicantId(params: {
  year: number;
  courseCode: string;
  globalSequence: number;
}): string {
  const course = params.courseCode.trim().toUpperCase();
  return `${twoDigitYear(params.year)}-${course}-${padSequence(params.globalSequence)}`;
}

export function formatAcceptanceId(params: {
  year: number;
  courseCode: string;
  instituteTag: string;
  instituteSequence: number;
}): string {
  const course = params.courseCode.trim().toUpperCase();
  const ins = params.instituteTag.trim().toUpperCase();
  return `${twoDigitYear(params.year)}-${course}-${ins}-${padSequence(params.instituteSequence)}`;
}
