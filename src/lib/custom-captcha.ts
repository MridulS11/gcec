import crypto from "crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const VERIFIED_TTL_MS = 3 * 60 * 1000;

const usedNonces = new Map<string, number>();

function getCaptchaSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.TURNSTILE_SECRET_KEY ||
    "dev-only-gcec-a2a-secret-change-in-prod"
  );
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

function hashAnswer(nonce: string, answer: string): string {
  return crypto
    .createHash("sha256")
    .update(`${nonce}:${answer.trim().toUpperCase()}`)
    .digest("hex");
}

function pruneUsedNonces(now: number) {
  for (const [nonce, exp] of usedNonces.entries()) {
    if (exp <= now) usedNonces.delete(nonce);
  }
}

function buildCaptchaSvg(code: string, dark: boolean): string {
  const width = 196;
  const height = 54;
  const bg = dark ? "#0b1629" : "#f8fafc";
  const gridColor = dark ? "#1e293b" : "#e2e8f0";
  const lineColors = dark
    ? ["rgba(245,158,11,0.35)", "rgba(96,165,250,0.32)"]
    : ["rgba(11,31,58,0.18)", "rgba(217,119,6,0.28)"];
  const charColors = dark
    ? ["#f8fafc", "#fbbf24", "#93c5fd"]
    : ["#0B1F3A", "#1e3a5f", "#b45309"];

  const gridLines: string[] = [];
  for (let x = 20; x < width; x += 22) {
    gridLines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="${gridColor}" stroke-width="1"/>`,
    );
  }
  for (let y = 14; y < height; y += 14) {
    gridLines.push(
      `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${gridColor}" stroke-width="1"/>`,
    );
  }

  const curves: string[] = [];
  for (let i = 0; i < 3; i++) {
    const y1 = 10 + crypto.randomInt(height - 20);
    const cy1 = 4 + crypto.randomInt(height - 8);
    const cy2 = 4 + crypto.randomInt(height - 8);
    const y2 = 10 + crypto.randomInt(height - 20);
    const color = lineColors[i % lineColors.length];
    curves.push(
      `<path d="M 0 ${y1} C 65 ${cy1}, 130 ${cy2}, ${width} ${y2}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round"/>`,
    );
  }

  const dots: string[] = [];
  for (let i = 0; i < 18; i++) {
    const cx = 8 + crypto.randomInt(width - 16);
    const cy = 6 + crypto.randomInt(height - 12);
    const r = 1 + (crypto.randomInt(2) * 0.6);
    const fill = i % 3 === 0 ? lineColors[1] : lineColors[0];
    dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`);
  }

  const chars: string[] = [];
  for (let i = 0; i < code.length; i++) {
    const x = 22 + i * 28 + crypto.randomInt(-3, 4);
    const y = 35 + crypto.randomInt(-4, 5);
    const rot = crypto.randomInt(-18, 19);
    const size = 23 + crypto.randomInt(0, 4);
    const color = charColors[crypto.randomInt(charColors.length)];
    chars.push(
      `<text x="${x}" y="${y}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="${size}" font-weight="800" fill="${color}" transform="rotate(${rot} ${x} ${y})" text-anchor="middle">${code[i]}</text>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Security verification code"><rect width="${width}" height="${height}" rx="8" fill="${bg}"/>${gridLines.join("")}${dots.join("")}${curves.join("")}${chars.join("")}</svg>`;
}

export function createCustomCaptchaChallenge(params?: {
  action?: string;
  dark?: boolean;
}) {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  }
  const nonce = crypto.randomBytes(12).toString("hex");
  const action = (params?.action || "login").trim().toLowerCase();
  const exp = Date.now() + CHALLENGE_TTL_MS;
  const answerHash = hashAnswer(nonce, code);

  const challengeToken = signPayload({
    kind: "challenge",
    nonce,
    answerHash,
    action,
    exp,
  });

  const svg = buildCaptchaSvg(code, Boolean(params?.dark));
  const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;

  return {
    challengeToken,
    svgDataUri,
    expiresInSec: Math.floor(CHALLENGE_TTL_MS / 1000),
  };
}

export function verifyCustomCaptchaAnswer(params: {
  challengeToken: string;
  answer: string;
}): { ok: true; verifiedToken: string } | { ok: false; error: string } {
  const payload = verifySignedPayload(params.challengeToken);
  if (!payload || payload.kind !== "challenge") {
    return {
      ok: false,
      error: "Verification challenge expired. Please refresh and try again.",
    };
  }
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (exp <= Date.now()) {
    return {
      ok: false,
      error: "Verification challenge expired. Please refresh and try again.",
    };
  }

  const nonce = typeof payload.nonce === "string" ? payload.nonce : "";
  const storedHash =
    typeof payload.answerHash === "string" ? payload.answerHash : "";
  const action = typeof payload.action === "string" ? payload.action : "login";

  if (!nonce || !storedHash) {
    return { ok: false, error: "Invalid verification challenge." };
  }

  const computedHash = hashAnswer(nonce, params.answer || "");
  const a = Buffer.from(storedHash, "hex");
  const b = Buffer.from(computedHash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      error: "Incorrect verification code. Please try again.",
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

export function verifyCustomCaptchaToken(params: {
  token: unknown;
  expectedAction?: string;
}): { ok: true } | { ok: false; error: string } {
  const now = Date.now();
  pruneUsedNonces(now);

  const payload = verifySignedPayload(params.token);
  if (!payload || payload.kind !== "verified") {
    return {
      ok: false,
      error: "Please complete the human verification to continue.",
    };
  }

  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (exp <= now) {
    return {
      ok: false,
      error: "Human verification expired. Please verify again.",
    };
  }

  const nonce = typeof payload.nonce === "string" ? payload.nonce : "";
  if (!nonce) {
    return {
      ok: false,
      error: "Invalid verification token. Please try again.",
    };
  }

  if (usedNonces.has(nonce)) {
    return {
      ok: false,
      error: "Verification token already used. Please refresh and verify again.",
    };
  }

  if (
    params.expectedAction &&
    typeof payload.action === "string" &&
    payload.action !== params.expectedAction.trim().toLowerCase()
  ) {
    return {
      ok: false,
      error: "Verification mismatch. Please refresh and try again.",
    };
  }

  usedNonces.set(nonce, exp);
  return { ok: true };
}
