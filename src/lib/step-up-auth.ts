import type { SessionPayload } from "./demo-session";
import { verifyPassword } from "./password";
import { isQuickLoginEnabled } from "./quick-login";
import { decryptTotpSecret, verifyTotpCodeWithStep } from "./totp";
import { claimTotpTimeStep } from "./totp-challenge";
import { resolveSessionDbUser } from "./totp-user";

export interface StepUpCredentials {
  currentPassword?: string | null;
  currentTotpCode?: string | null;
}

/**
 * Reads optional step-up verification credentials from request headers
 * (useful for DELETE requests that do not carry a JSON body).
 */
export function readStepUpHeaders(headers: Headers): StepUpCredentials {
  return {
    currentPassword: headers.get("x-step-up-password")?.trim() || null,
    currentTotpCode: headers.get("x-step-up-totp")?.trim() || null,
  };
}

/**
 * Verifies recent reauthentication (password or TOTP code) before executing
 * high-risk administrative actions (#35, #109).
 */
export async function verifyStepUpAuth(params: {
  session: SessionPayload;
  currentPassword?: string | null;
  currentTotpCode?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { session } = params;

  // Demo sessions have no user-chosen password when ENVIRONMENT=test.
  if (session.userId.startsWith("demo-") && isQuickLoginEnabled()) {
    return { ok: true };
  }

  const dbUser = await resolveSessionDbUser(session);
  if (!dbUser || !dbUser.isActive) {
    return { ok: false, error: "Account not found or inactive." };
  }

  const totpCode = (params.currentTotpCode ?? "").replace(/\D/g, "");
  const password = (params.currentPassword ?? "").trim();

  if (totpCode.length === 6 && dbUser.totpEnabled && dbUser.totpSecretEncrypted) {
    const secret = decryptTotpSecret(dbUser.totpSecretEncrypted);
    if (!secret) {
      return {
        ok: false,
        error: "Unable to read authenticator configuration.",
      };
    }
    const matchedStep = verifyTotpCodeWithStep(secret, totpCode);
    if (matchedStep === null) {
      return {
        ok: false,
        error: "Invalid 6-digit authenticator code.",
      };
    }
    const claimed = await claimTotpTimeStep(dbUser.id, matchedStep);
    if (!claimed) {
      return {
        ok: false,
        error: "This authenticator code was already used. Please wait for the next code.",
      };
    }
    return { ok: true };
  }

  if (password.length > 0) {
    const valid = await verifyPassword(password, dbUser.passwordHash);
    if (!valid) {
      return { ok: false, error: "Incorrect current password." };
    }
    return { ok: true };
  }

  return {
    ok: false,
    error: dbUser.totpEnabled
      ? "Please confirm your current password or 6-digit authenticator code to authorize this action."
      : "Please confirm your current password to authorize this action.",
  };
}
