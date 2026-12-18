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
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret_encrypted TEXT;",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE;",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enrolled_at TIMESTAMPTZ;",
      `CREATE TABLE IF NOT EXISTS totp_setup_challenges (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        secret_encrypted TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      "CREATE INDEX IF NOT EXISTS totp_setup_challenges_user_idx ON totp_setup_challenges (user_id);",
      "CREATE INDEX IF NOT EXISTS totp_setup_challenges_expires_idx ON totp_setup_challenges (expires_at);",
    ];

    for (const stmt of statements) {
      await client.query(stmt);
    }

    console.log("Authenticator schema migration completed successfully.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to apply authenticator schema migration:", err);
  process.exit(1);
});
