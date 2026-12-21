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
      "ALTER TABLE institutes ADD COLUMN IF NOT EXISTS photo_url TEXT;",
      "ALTER TABLE student_submissions ADD COLUMN IF NOT EXISTS photo_url TEXT;",
      "ALTER TABLE institute_members ADD COLUMN IF NOT EXISTS photo_url TEXT;",
      "ALTER TABLE a2a_staff_members ADD COLUMN IF NOT EXISTS photo_url TEXT;",
    ];

    for (const stmt of statements) {
      await client.query(stmt);
    }

    console.log("Photo URL columns added successfully.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to add photo_url columns:", err);
  process.exit(1);
});
