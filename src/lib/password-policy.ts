export const PASSWORD_MIN_LENGTH = 8;

export interface PasswordRuleResult {
  id: "length" | "uppercase" | "number" | "special";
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
 * - At least 8 characters
 * - At least 1 uppercase letter (A-Z)
 * - At least 1 number (0-9)
 * - At least 1 special character (non-alphanumeric)
 */
export function validatePasswordStrength(
  password: string,
): PasswordValidationResult {
  const rules: PasswordRuleResult[] = [
    {
      id: "length",
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met: password.length >= PASSWORD_MIN_LENGTH,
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
  ];

  const unmet = rules.filter((r) => !r.met);
  if (unmet.length === 0) {
    return { valid: true, rules, error: null };
  }

  return {
    valid: false,
    rules,
    error:
      "Password must be at least 8 characters long and include at least 1 uppercase letter, 1 number, and 1 special character.",
  };
}
