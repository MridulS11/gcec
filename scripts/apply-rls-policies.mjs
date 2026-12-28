import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { resolveScriptDbSsl } from "./db-ssl.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  try {
    process.loadEnvFile?.(".env");
  } catch {
    // Ignore if .env is absent or already loaded
  }

  const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_ADMIN_URL or DATABASE_URL is not set");
  }

  const sqlPath = path.join(__dirname, "apply-rls-policies.sql");
  const sqlContent = fs.readFileSync(sqlPath, "utf8");

  const pool = new Pool({
    connectionString,
    ssl: resolveScriptDbSsl(connectionString),
  });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(sqlContent);
    await client.query("COMMIT");

    const summary = await client.query(`
      SELECT
        (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') AS total_tables,
        (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity) AS rls_enabled,
        (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity) AS rls_forced,
        (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS total_policies,
        (SELECT count(DISTINCT tablename) FROM pg_policies WHERE schemaname = 'public') AS tables_with_policies,
        (SELECT count(*) FROM information_schema.role_table_grants
          WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'PUBLIC')) AS anon_auth_public_grants
    `);
    console.log("RLS_APPLIED_SUMMARY:", JSON.stringify(summary.rows[0]));
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to apply RLS policies:", err.message || err);
  process.exit(1);
});
