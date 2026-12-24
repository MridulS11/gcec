import crypto from "crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Derives a 256-bit AES key from `TOTP_ENCRYPTION_KEY` (falling back to `AUTH_SECRET`). */
function getEncryptionKey(): Buffer {
  const raw = (
    process.env.TOTP_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET ||
    ""
  ).trim();
  if (!raw) {
    throw new Error(
      "TOTP_ENCRYPTION_KEY or AUTH_SECRET environment variable is required.",
    );
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(encoded: string): Buffer {
  const cleaned = encoded.toUpperCase().replace(/[\s=-]+/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/** Generates a random RFC 4648 Base32 secret suitable for authenticator apps (default 160-bit). */
export function generateBase32Secret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

/**
 * Encrypts a TOTP secret at rest using AES-256-GCM.
 * Format: `v1:<12-byte iv hex>:<16-byte authTag hex>:<ciphertext hex>`.
 */
export function encryptTotpSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${ciphertext.toString("hex")}`;
}

/** Decrypts and authenticates an AES-256-GCM `v1:` TOTP secret. Returns `null` if tampered. */
export function decryptTotpSecret(encoded: string): string | null {
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return null;

  try {
    const iv = Buffer.from(parts[1], "hex");
    const authTag = Buffer.from(parts[2], "hex");
    const ciphertext = Buffer.from(parts[3], "hex");
    if (iv.length !== 12 || authTag.length !== 16) return null;

    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    return null;
  }
}

export function buildOtpAuthUri(params: {
  email: string;
  secret: string;
  issuer?: string;
}): string {
  const issuer = params.issuer ?? "GCEC";
  const label = encodeURIComponent(`${issuer}:${params.email}`);
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function generateTotpCode(
  secretBase32: string,
  timestampMs = Date.now(),
  periodSec = 30,
  digits = 6,
): string {
  const keyBuf = base32Decode(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / periodSec);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac("sha1", keyBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, "0");
}

/**
 * Verifies a 6-digit TOTP code against `±window` 30-second steps in constant time.
 * Returns the matched integer time-step for replay protection, or `null` if invalid.
 */
export function verifyTotpCodeWithStep(
  secretBase32: string,
  code: string,
  window = 1,
): number | null {
  const normalized = code.trim();
  if (!/^\d{6}$/.test(normalized)) return null;

  const nowMs = Date.now();
  const periodSec = 30;
  const codeBuf = Buffer.from(normalized, "utf8");
  let matchedStep: number | null = null;

  for (let stepOffset = -window; stepOffset <= window; stepOffset++) {
    const candidateMs = nowMs + stepOffset * periodSec * 1000;
    const candidate = generateTotpCode(secretBase32, candidateMs, periodSec, 6);
    const candidateBuf = Buffer.from(candidate, "utf8");
    if (
      candidateBuf.length === codeBuf.length &&
      crypto.timingSafeEqual(candidateBuf, codeBuf)
    ) {
      matchedStep = Math.floor(candidateMs / 1000 / periodSec);
    }
  }

  return matchedStep;
}

export function verifyTotpCode(
  secretBase32: string,
  code: string,
  window = 1,
): boolean {
  return verifyTotpCodeWithStep(secretBase32, code, window) !== null;
}
