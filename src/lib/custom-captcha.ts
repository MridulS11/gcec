import crypto from "crypto";
import { lt } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { captchaUsedNonces } from "@/db/schema";

const DEFAULT_DIFFICULTY = 4; // hex digest starts with "0000" (~65,536 hashes)
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const VERIFIED_TTL_MS = 3 * 60 * 1000;

function getCaptchaSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET environment variable is required.");
  }
  return secret;
}

function signPayload(payload: Record<string, unknown>): string {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getCaptchaSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

function verifySignedPayload(token: unknown): Record<string, unknown> | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getCaptchaSecret())
    .update(data)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Issues a signed SHA-256 Proof-of-Work challenge for the custom automatic CAPTCHA.
 * Clients find a `solution` such that `sha256(nonce + ":" + solution)` starts with `difficulty` zeros.
 */
export function createCustomCaptchaChallenge(params?: { action?: string }) {
  const nonce = crypto.randomBytes(12).toString("hex");
  const action = (params?.action || "login").trim().toLowerCase();
  const difficulty = DEFAULT_DIFFICULTY;
  const exp = Date.now() + CHALLENGE_TTL_MS;

  const challengeToken = signPayload({
    kind: "pow_challenge",
    nonce,
    difficulty,
    action,
    exp,
  });

  return {
    challengeToken,
    nonce,
    difficulty,
    expiresInSec: Math.floor(CHALLENGE_TTL_MS / 1000),
  };
}

/**
 * Verifies the client's PoW solution against the signed challenge and mints
 * a short-lived, single-use `verifiedToken` consumed by `/api/auth/otp/{send,verify}`.
 */
export function verifyCustomCaptchaSolution(params: {
  challengeToken: string;
  solution: string;
}): { ok: true; verifiedToken: string } | { ok: false; error: string } {
  const payload = verifySignedPayload(params.challengeToken);
  if (!payload || payload.kind !== "pow_challenge") {
    return {
      ok: false,
      error: "Verification challenge expired. Please retry.",
    };
  }
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (exp <= Date.now()) {
    return {
      ok: false,
      error: "Verification challenge expired. Please retry.",
    };
  }

  const nonce = typeof payload.nonce === "string" ? payload.nonce : "";
  const difficulty =
    typeof payload.difficulty === "number"
      ? payload.difficulty
      : DEFAULT_DIFFICULTY;
  const action = typeof payload.action === "string" ? payload.action : "login";

  if (!nonce || !params.solution) {
    return { ok: false, error: "Invalid verification challenge." };
  }

  const digest = crypto
    .createHash("sha256")
    .update(`${nonce}:${params.solution}`)
    .digest("hex");

  const prefix = "0".repeat(Math.max(1, Math.min(difficulty, 5)));
  if (!digest.startsWith(prefix)) {
    return {
      ok: false,
      error: "Automatic human verification failed. Please retry.",
    };
  }

  const verifiedToken = signPayload({
    kind: "verified",
    nonce,
    action,
    exp: Date.now() + VERIFIED_TTL_MS,
  });

  return { ok: true, verifiedToken };
}

export async function verifyCustomCaptchaToken(params: {
  token: unknown;
  expectedAction?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const now = Date.now();
  const payload = verifySignedPayload(params.token);
  if (!payload || payload.kind !== "verified") {
    return {
      ok: false,
      error: "Please wait for automatic human verification to finish.",
    };
  }

  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (exp <= now) {
    return {
      ok: false,
      error: "Human verification expired. Please wait for re-verification.",
    };
  }

  const nonce = typeof payload.nonce === "string" ? payload.nonce : "";
  if (!nonce) {
    return {
      ok: false,
      error: "Invalid verification token. Please retry.",
    };
  }

  if (
    params.expectedAction &&
    typeof payload.action === "string" &&
    payload.action !== params.expectedAction.trim().toLowerCase()
  ) {
    return {
      ok: false,
      error: "Verification mismatch. Please refresh and retry.",
    };
  }

  // Purge expired nonces and atomically claim this nonce in Postgres so
  // replay protection holds across all serverless instances.
  const [claimed] = await withRlsContext({ mode: "auth_system" }, async (tx) => {
    await tx
      .delete(captchaUsedNonces)
      .where(lt(captchaUsedNonces.expiresAt, new Date(now)));

    return tx
      .insert(captchaUsedNonces)
      .values({ nonce, expiresAt: new Date(exp) })
      .onConflictDoNothing()
      .returning({ nonce: captchaUsedNonces.nonce });
  });

  if (!claimed) {
    return {
      ok: false,
      error: "Verification token already used. Please retry.",
    };
  }

  return { ok: true };
}
