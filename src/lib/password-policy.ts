export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

// Curated denylist of common weak/leaked passwords (lowercase normalized).
const COMMON_WEAK_PASSWORDS = new Set([
  "password123!",
  "password1234!",
  "password12345",
  "p@ssw0rd123!",
  "p@ssword1234",
  "qwerty12345!",
  "qwerty123456!",
  "admin123456!",
  "administrator1!",
  "welcome1234!",
  "welcome@1234",
  "letmein1234!",
  "changeme123!",
  "iloveyou123!",
  "sunshine123!",
  "trustno1234!",
  "dragon12345!",
  "monkey12345!",
  "baseball123!",
  "football123!",
  "master12345!",
  "superman123!",
  "abc12345678!",
  "1234567890a!",
  "a1234567890!",
  "gcec1234567!",
  "gcec@2026123",
  "scholarship1!",
]);

const WEAK_SUBSTRINGS = [
  "password123",
  "qwerty123",
  "admin123",
  "12345678",
  "welcome123",
  "gcec1234",
];

/** Returns true if the password matches known weak/common patterns. */
export function isCommonWeakPassword(password: string): boolean {
  const lower = password.trim().toLowerCase();
  if (!lower) return false;
  if (COMMON_WEAK_PASSWORDS.has(lower)) return true;
  if (WEAK_SUBSTRINGS.some((sub) => lower.includes(sub))) return true;
  // Reject passwords that are almost entirely one repeated character
  if (lower.length >= 8 && new Set(lower).size <= 3) return true;
  return false;
}

export interface PasswordRuleResult {
  id: "length" | "uppercase" | "number" | "special" | "notCommon";
  label: string;
  met: boolean;
}

export interface PasswordValidationResult {
  valid: boolean;
  rules: PasswordRuleResult[];
  error: string | null;
}

/**
 * Validates password complexity requirements:
 * - Between 12 and 128 characters
 * - At least 1 uppercase letter (A-Z)
 * - At least 1 number (0-9)
 * - At least 1 special character (non-alphanumeric)
 * - Not a commonly used or easily guessed password
 */
export function validatePasswordStrength(
  password: string,
): PasswordValidationResult {
  const rules: PasswordRuleResult[] = [
    {
      id: "length",
      label: `Between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters`,
      met:
        password.length >= PASSWORD_MIN_LENGTH &&
        password.length <= PASSWORD_MAX_LENGTH,
    },
    {
      id: "uppercase",
      label: "At least 1 uppercase letter (A–Z)",
      met: /[A-Z]/.test(password),
    },
    {
      id: "number",
      label: "At least 1 number (0–9)",
      met: /[0-9]/.test(password),
    },
    {
      id: "special",
      label: "At least 1 special character (!@#$%^&*...)",
      met: /[^A-Za-z0-9]/.test(password),
    },
    {
      id: "notCommon",
      label: "Not a common or easily guessed password",
      met: password.length > 0 && !isCommonWeakPassword(password),
    },
  ];

  const unmet = rules.filter((r) => !r.met);
  if (unmet.length === 0) {
    return { valid: true, rules, error: null };
  }

  return {
    valid: false,
    rules,
    error: `Password must be ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} characters long, include at least 1 uppercase letter, 1 number, and 1 special character, and not be a common password.`,
  };
}
