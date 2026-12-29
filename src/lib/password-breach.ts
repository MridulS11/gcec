import crypto from "crypto";
import { validatePasswordStrength } from "./password-policy";

/**
 * Checks Have I Been Pwned Pwned Passwords using k-anonymity (only the first
 * 5 hex chars of the SHA-1 hash leave the server). Fails open on network errors
 * or timeouts so signups/resets are never blocked by third-party outages.
 */
export async function isPasswordBreachedHibp(password: string): Promise<boolean> {
  const sha1 = crypto
    .createHash("sha1")
    .update(password, "utf8")
    .digest("hex")
    .toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: {
        "Add-Padding": "true",
        "User-Agent": "GCEC-A2A-Portal-PasswordCheck",
      },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const text = await res.text();
    for (const line of text.split(/\r?\n/)) {
      const [hashSuffix, countStr] = line.split(":");
      if (hashSuffix?.trim().toUpperCase() === suffix) {
        const count = Number.parseInt(countStr?.trim() ?? "0", 10);
        return Number.isFinite(count) && count > 0;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Full server-side password check combining static policy (#14), local
 * common-password denylist, email local-part check, and HIBP k-anonymity (#15).
 */
export async function validatePasswordOnServer(
  password: string,
  email?: string,
): Promise<{ valid: true } | { valid: false; error: string }> {
  const policy = validatePasswordStrength(password);
  if (!policy.valid) {
    return {
      valid: false,
      error: policy.error || "Password does not meet complexity requirements.",
    };
  }

  if (email) {
    const localPart = email.trim().toLowerCase().split("@")[0] ?? "";
    if (
      localPart.length >= 4 &&
      password.toLowerCase().includes(localPart)
    ) {
      return {
        valid: false,
        error: "Password must not contain your email username.",
      };
    }
  }

  const breached = await isPasswordBreachedHibp(password);
  if (breached) {
    return {
      valid: false,
      error:
        "This password has appeared in a known data breach. Please choose a different password.",
    };
  }

  return { valid: true };
}
