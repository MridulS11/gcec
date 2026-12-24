import { Pool } from "pg";
import { resolveScriptDbSsl } from "./db-ssl.mjs";

const FULL_PERMISSIONS = {
  students: { view: true, manage: true },
  institutes: { view: true, manage: true },
  scholarships: { view: true, manage: true },
  staff: { view: true, manage: true },
  rolesAccess: { view: true, manage: true },
  activity: { view: true, manage: true },
};

async function main() {
  try {
    process.loadEnvFile?.(".env");
  } catch {
    // Ignore if .env is absent or already loaded
  }

  const email = (process.argv[2] || process.env.A2A_BOOTSTRAP_EMAIL || "")
    .trim()
    .toLowerCase();
  const fullName = (
    process.argv[3] ||
    process.env.A2A_BOOTSTRAP_NAME ||
    "A2A Super Admin"
  ).trim();

  if (!email || !email.includes("@")) {
    throw new Error(
      "Usage: node scripts/create-first-a2a-superadmin.mjs <email> [fullName]",
    );
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const pool = new Pool({
    connectionString,
    ssl: resolveScriptDbSsl(connectionString),
  });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const existing = await client.query(
      `SELECT id, email FROM a2a_staff_members
       WHERE access_level = 'SUPER_ADMIN' OR is_super_admin = TRUE
       LIMIT 1`,
    );
    if (existing.rows.length > 0) {
      throw new Error(
        `An A2A Super-Admin already exists (${existing.rows[0].email}). Use Transfer Super-Admin instead.`,
      );
    }

    const roleRes = await client.query(
      `SELECT id, name FROM a2a_roles WHERE access_level = 'SUPER_ADMIN' LIMIT 1`,
    );
    const superRole = roleRes.rows[0] ?? null;

    await client.query(
      `INSERT INTO a2a_staff_members (
         staff_code, role_id, role_name, has_custom_access, email, full_name,
         designation, access_level, permissions, scoped_department_ids, is_super_admin
       ) VALUES ($1, $2, $3, FALSE, $4, $5, $6, 'SUPER_ADMIN', $7::jsonb, '[]'::jsonb, TRUE)`,
      [
        "A2A-0001",
        superRole?.id ?? null,
        superRole?.name ?? "A2A Super-Admin",
        email,
        fullName,
        "A2A Headquarters Super-Admin",
        JSON.stringify(FULL_PERMISSIONS),
      ],
    );

    await client.query("COMMIT");
    console.log(`Created initial A2A Super-Admin: ${email}`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
