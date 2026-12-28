import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { getActiveRlsStore } from "./rls-storage";

// Reuse the pg Pool across hot reloads in dev so Next.js doesn't leak connections.
const globalForDb = globalThis as unknown as {
  pool: Pool | undefined;
};

const connectionString = process.env.DATABASE_URL;
const isSupabase = connectionString?.includes("supabase") ?? false;

function isLocalPostgresUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

/** Accepts PEM (with literal or escaped newlines), base64-encoded PEM, or bare DER base64. */
function normalizeCaCert(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const unescaped = trimmed.replace(/\\n/g, "\n");
  if (unescaped.includes("-----BEGIN CERTIFICATE-----")) {
    return unescaped;
  }
  const decoded = Buffer.from(trimmed, "base64").toString("utf8");
  if (decoded.includes("-----BEGIN CERTIFICATE-----")) {
    return decoded;
  }
  const body = trimmed.replace(/\s+/g, "").match(/.{1,64}/g)?.join("\n");
  if (!body) return undefined;
  return `-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`;
}

const databaseCaCert = normalizeCaCert(process.env.DATABASE_CA_CERT);
const isLocalDb = isLocalPostgresUrl(connectionString);

function isSupabaseTransactionPoolerUrl(url?: string): boolean {
  if (!url || !url.includes("supabase")) return false;
  try {
    return new URL(url).port === "6543";
  } catch {
    return url.includes(":6543");
  }
}

const isSupabaseTransactionPooler =
  isSupabaseTransactionPoolerUrl(connectionString);

// Supabase Session Pooler (:5432) enforces a strict client cap in session mode,
// so keep max=1 there; Transaction Pooler (:6543) multiplexes transactions so
// max=5 is safe for concurrent queries. Verify TLS for every non-local connection.
const pool =
  globalForDb.pool ??
  new Pool({
    connectionString,
    max: isSupabase && !isSupabaseTransactionPooler ? 1 : 5,
    idleTimeoutMillis: 1000,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true,
    ssl: isLocalDb
      ? undefined
      : {
          rejectUnauthorized: true,
          ...(databaseCaCert ? { ca: databaseCaCert } : {}),
        },
  });

if (!globalForDb.pool) {
  pool.on("error", () => {
    // Prevent unhandled errors when idle pooler sessions are recycled
  });
}

globalForDb.pool = pool;

// PostgreSQL error codes for connection exhaustion, drops, and server restarts.
const TRANSIENT_DB_CODES = new Set(["53300", "08006", "08001", "57P01"]);

/** Checks whether an error (or its nested cause) is a retryable pooler/network fault. */
function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown; cause?: unknown };
  if (typeof e.code === "string" && TRANSIENT_DB_CODES.has(e.code)) {
    return true;
  }
  const msg = typeof e.message === "string" ? e.message.toLowerCase() : "";
  if (
    msg.includes("maxclientsinsessionmode") ||
    msg.includes("max clients") ||
    msg.includes("remaining connection slots") ||
    msg.includes("connection terminated") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout")
  ) {
    return true;
  }
  if (e.cause && e.cause !== err) {
    return isTransientDbError(e.cause);
  }
  return false;
}

/** Retries a database operation with linear backoff + jitter on transient pooler errors. */
export async function withDbRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientDbError(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 80);
      await new Promise((resolve) =>
        setTimeout(resolve, 150 * attempt + jitter),
      );
    }
  }
  throw lastError;
}

export const rawDb = drizzle(pool, { schema });

type DbInstance = typeof rawDb;

/**
 * Transparent Proxy over `rawDb`: when executed inside `withRlsContext(...)`,
 * every query automatically runs on the active transaction carrying the
 * transaction-local `app.*` RLS GUCs (safe for `pool.max = 1`).
 */
export const db: DbInstance = new Proxy(rawDb, {
  get(target, prop, receiver) {
    const active = getActiveRlsStore<DbInstance>();
    const impl = active?.tx ?? target;
    const value = Reflect.get(impl, prop, active ? impl : receiver);
    return typeof value === "function" ? value.bind(impl) : value;
  },
});

export function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  return record.code === "23505" || record.cause?.code === "23505";
}

export { pool };
