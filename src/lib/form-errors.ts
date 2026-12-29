import type { z } from "zod";

export const FIELD_LABEL_OVERRIDES: Record<string, string> = {
  fullName: "Full Name",
  name: "Name",
  email: "Email Address",
  invitedEmail: "Invited Email",
  applicantEmail: "Applicant Email",
  password: "Password",
  confirmPassword: "Confirm Password",
  newPassword: "New Password",
  currentPassword: "Current Password",
  otp: "Verification Code (OTP)",
  code: "Code",
  disconnectCode: "Authenticator Code",
  captcha: "Security Verification",
  turnstileToken: "Security Verification",
  dob: "Date of Birth",
  dateOfBirth: "Date of Birth",
  gender: "Gender",
  nationality: "Nationality",
  phone: "Phone Number",
  registrarPhone: "Registrar Phone",
  passportNumber: "Passport Number",
  address: "Address",
  country: "Country",
  state: "State / Province",
  city: "City",
  pincode: "Pincode / Postal Code",
  postalCode: "Postal Code",
  website: "Website URL",
  officialName: "Official Name",
  instituteCode: "Institute Code",
  instituteId: "Institute",
  shortTag: "Short Tag",
  description: "Description",
  photoUrl: "Profile Photo",
  secondaryBoard: "Secondary Education Board",
  secondaryYear: "Secondary Passing Year",
  secondaryScore: "Secondary Score",
  secondaryTranscriptUrl: "Secondary Transcript",
  graduationUniversity: "Graduation University",
  graduationDegree: "Graduation Degree",
  graduationYear: "Graduation Year",
  graduationScore: "Graduation Score",
  graduationTranscriptUrl: "Graduation Transcript",
  coursePreference: "Course Preference",
  subjectPreferences: "Subject Preferences",
  institutePreferences: "Institute Preferences",
  specializationName: "Specialization Name",
  addFeeAmount: "Annual Fee",
  feeAmount: "Annual Fee",
  feeCurrency: "Fee Currency",
  durationYears: "Duration (Years)",
  termType: "Term Type",
  startYear: "Start Year",
  courseId: "Course",
  courseCode: "Course Code",
  masterCourseId: "Standardized Course",
  departmentId: "Department",
  parentDepartmentId: "Parent Department",
  scopedDepartmentIds: "Department Scope",
  regionOrCountryScope: "Region / Country Scope",
  subjectName: "Subject Name",
  subjectCode: "Subject Code",
  yearNumber: "Year Number",
  termNumber: "Term Number",
  credits: "Credits",
  weeklyTheoryCount: "Weekly Theory Classes",
  weeklyLabCount: "Weekly Lab Classes",
  topics: "Topics",
  designation: "Designation",
  roleId: "Role",
  roleName: "Role Name",
  accessLevel: "Access Level",
  permissions: "Permissions",
  sponsor: "Sponsor",
  amountType: "Scholarship Type",
  percentage: "Scholarship Percentage",
  flatAmount: "Flat Amount",
  flatCurrency: "Currency",
  title: "Title",
  comment: "Comment",
  reviewComment: "Review Comment",
  documents: "Documents",
  certifications: "Certifications",
  extracurriculars: "Extracurriculars",
};

const WRAPPER_SEGMENTS = new Set([
  "personalInfo",
  "educationalInfo",
  "meritCredentials",
  "data",
  "payload",
]);

function segmentToTitle(seg: string): string {
  if (FIELD_LABEL_OVERRIDES[seg]) return FIELD_LABEL_OVERRIDES[seg];
  return seg
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Converts a Zod `issue.path` array or field key string into a clear human label.
 */
export function humanizeFieldPath(
  path: readonly PropertyKey[] | string,
): string {
  const parts: readonly PropertyKey[] =
    typeof path === "string"
      ? path
          .split(".")
          .map((s) => s.trim())
          .filter(Boolean)
      : path;

  if (parts.length === 0) return "";

  const filtered = parts.filter((seg, idx) => {
    if (
      typeof seg === "string" &&
      WRAPPER_SEGMENTS.has(seg) &&
      idx < parts.length - 1
    ) {
      return false;
    }
    return true;
  });

  const out: string[] = [];
  for (const seg of filtered) {
    if (typeof seg === "number" || /^\d+$/.test(String(seg))) {
      const idxLabel = `#${Number(seg) + 1}`;
      if (out.length > 0) {
        out[out.length - 1] = `${out[out.length - 1]} ${idxLabel}`;
      } else {
        out.push(`Item ${idxLabel}`);
      }
      continue;
    }
    out.push(segmentToTitle(String(seg)));
  }

  return out.join(" — ");
}

/**
 * Prefixes a validation message with the causing field label if not already prefixed.
 */
export function formatFieldErrorMessage(
  fieldPath: readonly PropertyKey[] | string,
  message: string,
  customLabel?: string,
): string {
  const cleanMsg = message.trim();
  const label = (customLabel ?? humanizeFieldPath(fieldPath)).trim();
  if (!label) return cleanMsg;

  const lowerMsg = cleanMsg.toLowerCase();
  const lowerLabel = label.toLowerCase();
  if (
    lowerMsg.startsWith(`${lowerLabel}:`) ||
    lowerMsg.startsWith(`${lowerLabel} `) ||
    lowerMsg.startsWith(`"${lowerLabel}"`)
  ) {
    return cleanMsg;
  }

  return `${label}: ${cleanMsg}`;
}

/**
 * Formats multiple invalid fields into a clear summary naming the primary field
 * and listing any additional invalid field names.
 */
export function formatMultipleFieldErrors(
  entries: Array<[fieldPath: readonly PropertyKey[] | string, message: string]>,
  fallback = "Please check the highlighted fields.",
  customLabels?: Record<string, string | undefined>,
): string {
  if (entries.length === 0) return fallback;

  const seenLabels = new Set<string>();
  const unique: Array<{ label: string; message: string }> = [];

  for (const [fieldPath, rawMessage] of entries) {
    const key = typeof fieldPath === "string" ? fieldPath : fieldPath.map(String).join(".");
    const label = (
      customLabels?.[key] ?? humanizeFieldPath(fieldPath)
    ).trim();
    const dedupeKey = label ? label.toLowerCase() : rawMessage.toLowerCase();
    if (seenLabels.has(dedupeKey)) continue;
    seenLabels.add(dedupeKey);
    unique.push({
      label,
      message: formatFieldErrorMessage(fieldPath, rawMessage, label || undefined),
    });
  }

  const first = unique[0];
  if (!first) return fallback;
  if (unique.length === 1) return first.message;

  const restLabels = unique
    .slice(1)
    .map((e) => e.label || "Other field")
    .filter(Boolean);
  const shown = restLabels.slice(0, 4);
  const overflow = restLabels.length > 4 ? ", ..." : "";
  return `${first.message} (+${restLabels.length} more: ${shown.join(", ")}${overflow})`;
}

/**
 * Converts a ZodError into a field-attributed `{ error, fieldErrors }` response payload.
 */
export function formatZodError(
  error: z.ZodError,
  fallback = "Please check the highlighted fields.",
): { error: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const entries: Array<[readonly PropertyKey[], string]> = [];

  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "_form";
    const formatted = formatFieldErrorMessage(issue.path, issue.message);
    if (!fieldErrors[key]) {
      fieldErrors[key] = formatted;
    }
    entries.push([issue.path, issue.message]);
  }

  return {
    error: formatMultipleFieldErrors(entries, fallback),
    fieldErrors,
  };
}
