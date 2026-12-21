import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  pool: Pool | undefined;
};

const connectionString = process.env.DATABASE_URL;
const isSupabase = connectionString?.includes("supabase") ?? false;

const pool =
  globalForDb.pool ??
  new Pool({
    connectionString,
    max: isSupabase ? 1 : 5,
    idleTimeoutMillis: 1000,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true,
    ssl: isSupabase ? { rejectUnauthorized: false } : undefined,
  });

if (!globalForDb.pool) {
  pool.on("error", () => {
    // Prevent unhandled errors when idle pooler sessions are recycled
  });
}

globalForDb.pool = pool;

const TRANSIENT_DB_CODES = new Set(["53300", "08006", "08001", "57P01"]);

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

export const db = drizzle(pool, { schema });
export { pool };
