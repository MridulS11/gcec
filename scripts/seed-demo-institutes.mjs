import { Pool } from "pg";
import { resolveScriptDbSsl } from "./db-ssl.mjs";

async function main() {
  try {
    process.loadEnvFile?.(".env");
  } catch {
    // Ignore if .env is absent or already loaded
  }

  if (
    process.env.NODE_ENV === "production" ||
    process.env.ENVIRONMENT?.trim().toLowerCase() === "prod"
  ) {
    throw new Error(
      "Refusing to seed demo institutes in a production environment.",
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
    const existing = await client.query("SELECT id FROM institutes LIMIT 1");
    if (existing.rows.length > 0) {
      console.log("Institutes table is not empty; skipping demo seed.");
      return;
    }

    await client.query(
      `INSERT INTO institutes (
         institute_code, short_tag, name, owner_email, official_name, website,
         address, country_code, state_code, city_code, academic_year,
         validation_status, documents, validated_at, is_active
       ) VALUES
       (
         'PC-USCASA-26', 'PC', 'Princeton College', 'vc@pc-uscasa-26.edu',
         'Dr. Elena Vance', 'https://princetoncollege.example.edu',
         '100 Capitol Mall, Sacramento, CA', 'US', 'CA', 'SA', 26,
         'VALIDATED', $1::jsonb, NOW(), TRUE
       ),
       (
         'IITD-INDLDL-26', 'IITD', 'Delhi Institute of Technology', 'registrar@dit.example.ac.in',
         'Prof. R. K. Verma', 'https://dit.example.ac.in',
         'Hauz Khas, New Delhi', 'IN', 'DL', 'DL', 26,
         'PENDING_VALIDATION', $2::jsonb, NULL, FALSE
       )`,
      [
        JSON.stringify([
          {
            name: "State_Charter_Accreditation.pdf",
            sizeBytes: 1245000,
            mimeType: "application/pdf",
            url: "verified://gcec/institutes/State_Charter_Accreditation.pdf",
          },
        ]),
        JSON.stringify([
          {
            name: "UGC_Recognition_Certificate.pdf",
            sizeBytes: 2150000,
            mimeType: "application/pdf",
            url: "pending-storage://gcec/institutes/UGC_Recognition_Certificate.pdf",
          },
        ]),
      ],
    );

    console.log("Seeded demo institutes successfully.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
