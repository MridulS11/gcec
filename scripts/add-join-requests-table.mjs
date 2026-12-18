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
    await client.query("CREATE EXTENSION IF NOT EXISTS pg_trgm;");

    const statements = [
      `CREATE TABLE IF NOT EXISTS institute_join_requests (
        id SERIAL PRIMARY KEY,
        institute_id INTEGER NOT NULL REFERENCES institutes(id) ON DELETE CASCADE,
        applicant_email TEXT NOT NULL,
        applicant_name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        assigned_department_id INTEGER REFERENCES institute_departments(id) ON DELETE SET NULL,
        assigned_role_id INTEGER REFERENCES institute_roles(id) ON DELETE SET NULL,
        assigned_role_name TEXT,
        responded_by_email TEXT,
        responded_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      "CREATE INDEX IF NOT EXISTS inst_join_requests_inst_created_idx ON institute_join_requests (institute_id, created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS inst_join_requests_applicant_idx ON institute_join_requests (applicant_email, status);",
      "CREATE INDEX IF NOT EXISTS inst_join_requests_email_trgm_idx ON institute_join_requests USING gin (applicant_email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_join_requests_name_trgm_idx ON institute_join_requests USING gin (applicant_name gin_trgm_ops);",
    ];

    for (const stmt of statements) {
      await client.query(stmt);
    }

    console.log("Institute join requests table & indexes created successfully.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to create institute_join_requests table:", err);
  process.exit(1);
});
