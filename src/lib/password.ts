import crypto from "crypto";
import { promisify } from "util";

const scryptAsync = promisify(crypto.scrypt);

/**
 * Hashes a plaintext password asynchronously using Node's built-in scrypt KDF
 * with a unique 16-byte random salt so the event loop is never blocked.
 * Stored as `<saltHex>:<derivedKeyHex>`.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

/**
 * Verifies a plaintext password asynchronously against a `<salt>:<hash>` string
 * using constant-time comparison (`timingSafeEqual`) to prevent timing attacks.
 */
export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = (await scryptAsync(password, salt, 64)) as Buffer;
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}
