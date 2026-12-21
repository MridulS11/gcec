import { Pool } from "pg";

async function main() {
  try {
    process.loadEnvFile?.(".env");
  } catch {
    // Ignore if .env is absent or already loaded
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const isSupabase = connectionString.includes("supabase");
  const pool = new Pool({
    connectionString,
    ssl: isSupabase ? { rejectUnauthorized: false } : undefined,
  });
  const client = await pool.connect();

  try {
    const statements = [
      "ALTER TABLE institutes ADD COLUMN IF NOT EXISTS description TEXT;",
      "ALTER TABLE institutes ADD COLUMN IF NOT EXISTS custom_sections JSONB NOT NULL DEFAULT '[]'::jsonb;",
      "ALTER TABLE courses ADD COLUMN IF NOT EXISTS fee_amount DOUBLE PRECISION;",
      "ALTER TABLE courses ADD COLUMN IF NOT EXISTS fee_currency TEXT NOT NULL DEFAULT 'USD';",
    ];

    for (const stmt of statements) {
      await client.query(stmt);
    }

    console.log("Institute profile & course fee columns added successfully.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to add institute profile & course fee columns:", err);
  process.exit(1);
});
