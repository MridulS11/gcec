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
    max: isSupabase ? 2 : 5,
    idleTimeoutMillis: 2000,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true,
    ssl: isSupabase ? { rejectUnauthorized: false } : undefined,
  });

globalForDb.pool = pool;

export const db = drizzle(pool, { schema });
export { pool };
