/**
 * Returns the normalized runtime environment (`"test"` or `"prod"`).
 * Fails closed to `"prod"` for any value other than `"test"`.
 */
export function getAppEnvironment(): "test" | "prod" {
  return (process.env.ENVIRONMENT || "").trim().toLowerCase() === "test"
    ? "test"
    : "prod";
}

/**
 * Returns true ONLY when `ENVIRONMENT` is explicitly set to `"test"`
 * (case-insensitive, trimmed). Fails closed (`false`) for `"prod"`,
 * unset, or any unrecognized value so quick demo logins can never
 * accidentally remain active in production.
 */
export function isQuickLoginEnabled(): boolean {
  return (process.env.ENVIRONMENT || "").trim().toLowerCase() === "test";
}

// Triggered preview deployment check for ENVIRONMENT-gated quick login.
