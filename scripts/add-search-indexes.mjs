import { Pool } from "pg";
import { resolveScriptDbSsl } from "./db-ssl.mjs";

async function main() {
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
    await client.query("CREATE EXTENSION IF NOT EXISTS pg_trgm;");

    const statements = [
      // Trigram GIN indexes for substring ILIKE '%q%' searches
      // institutes
      "CREATE INDEX IF NOT EXISTS institutes_name_trgm_idx ON institutes USING gin (name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS institutes_code_trgm_idx ON institutes USING gin (institute_code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS institutes_owner_email_trgm_idx ON institutes USING gin (owner_email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS institutes_official_name_trgm_idx ON institutes USING gin (official_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS institutes_address_trgm_idx ON institutes USING gin (address gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS institutes_city_trgm_idx ON institutes USING gin (city gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS institutes_state_trgm_idx ON institutes USING gin (state gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS institutes_country_trgm_idx ON institutes USING gin (country gin_trgm_ops);",

      // master_courses
      "CREATE INDEX IF NOT EXISTS master_courses_name_trgm_idx ON master_courses USING gin (name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS master_courses_code_trgm_idx ON master_courses USING gin (code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS master_courses_level_trgm_idx ON master_courses USING gin (level gin_trgm_ops);",

      // student_submissions
      "CREATE INDEX IF NOT EXISTS student_sub_full_name_trgm_idx ON student_submissions USING gin (full_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS student_sub_applicant_id_trgm_idx ON student_submissions USING gin (applicant_id gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS student_sub_email_trgm_idx ON student_submissions USING gin (email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS student_sub_course_pref_trgm_idx ON student_submissions USING gin (course_preference gin_trgm_ops);",

      // scholarships
      "CREATE INDEX IF NOT EXISTS scholarships_title_trgm_idx ON scholarships USING gin (title gin_trgm_ops);",

      // courses
      "CREATE INDEX IF NOT EXISTS courses_title_trgm_idx ON courses USING gin (title gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS courses_course_id_trgm_idx ON courses USING gin (course_id gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS courses_course_code_trgm_idx ON courses USING gin (course_code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS courses_specialization_trgm_idx ON courses USING gin (specialization_name gin_trgm_ops);",

      // institute_departments
      "CREATE INDEX IF NOT EXISTS inst_depts_name_trgm_idx ON institute_departments USING gin (name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_depts_code_trgm_idx ON institute_departments USING gin (code gin_trgm_ops);",

      // institute_members
      "CREATE INDEX IF NOT EXISTS inst_members_full_name_trgm_idx ON institute_members USING gin (full_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_members_email_trgm_idx ON institute_members USING gin (email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_members_phone_trgm_idx ON institute_members USING gin (phone gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_members_code_trgm_idx ON institute_members USING gin (member_code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_members_desig_trgm_idx ON institute_members USING gin (designation gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_members_role_name_trgm_idx ON institute_members USING gin (role_name gin_trgm_ops);",

      // institute_invitations
      "CREATE INDEX IF NOT EXISTS inst_invitations_email_trgm_idx ON institute_invitations USING gin (invited_email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_invitations_desig_trgm_idx ON institute_invitations USING gin (designation gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_invitations_role_name_trgm_idx ON institute_invitations USING gin (role_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_invitations_status_trgm_idx ON institute_invitations USING gin (status gin_trgm_ops);",

      // institute_roles
      "CREATE INDEX IF NOT EXISTS inst_roles_name_trgm_idx ON institute_roles USING gin (name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_roles_desc_trgm_idx ON institute_roles USING gin (description gin_trgm_ops);",

      // institute_activities
      "CREATE INDEX IF NOT EXISTS inst_act_actor_name_trgm_idx ON institute_activities USING gin (actor_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_act_actor_email_trgm_idx ON institute_activities USING gin (actor_email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_act_actor_code_trgm_idx ON institute_activities USING gin (actor_member_code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_act_action_trgm_idx ON institute_activities USING gin (action gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_act_entity_label_trgm_idx ON institute_activities USING gin (entity_label gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS inst_act_details_trgm_idx ON institute_activities USING gin (details gin_trgm_ops);",

      // a2a_staff_members
      "CREATE INDEX IF NOT EXISTS a2a_staff_full_name_trgm_idx ON a2a_staff_members USING gin (full_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_staff_email_trgm_idx ON a2a_staff_members USING gin (email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_staff_phone_trgm_idx ON a2a_staff_members USING gin (phone gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_staff_code_trgm_idx ON a2a_staff_members USING gin (staff_code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_staff_desig_trgm_idx ON a2a_staff_members USING gin (designation gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_staff_role_name_trgm_idx ON a2a_staff_members USING gin (role_name gin_trgm_ops);",

      // a2a_staff_invitations
      "CREATE INDEX IF NOT EXISTS a2a_inv_email_trgm_idx ON a2a_staff_invitations USING gin (invited_email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_inv_desig_trgm_idx ON a2a_staff_invitations USING gin (designation gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_inv_role_name_trgm_idx ON a2a_staff_invitations USING gin (role_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_inv_status_trgm_idx ON a2a_staff_invitations USING gin (status gin_trgm_ops);",

      // a2a_roles
      "CREATE INDEX IF NOT EXISTS a2a_roles_name_trgm_idx ON a2a_roles USING gin (name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_roles_desc_trgm_idx ON a2a_roles USING gin (description gin_trgm_ops);",

      // a2a_departments
      "CREATE INDEX IF NOT EXISTS a2a_depts_name_trgm_idx ON a2a_departments USING gin (name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_depts_code_trgm_idx ON a2a_departments USING gin (code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_depts_scope_trgm_idx ON a2a_departments USING gin (region_or_country_scope gin_trgm_ops);",

      // a2a_activities
      "CREATE INDEX IF NOT EXISTS a2a_act_actor_name_trgm_idx ON a2a_activities USING gin (actor_name gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_act_actor_email_trgm_idx ON a2a_activities USING gin (actor_email gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_act_actor_code_trgm_idx ON a2a_activities USING gin (actor_staff_code gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_act_action_trgm_idx ON a2a_activities USING gin (action gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_act_entity_label_trgm_idx ON a2a_activities USING gin (entity_label gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS a2a_act_details_trgm_idx ON a2a_activities USING gin (details gin_trgm_ops);",

      // student_referrals
      "CREATE INDEX IF NOT EXISTS student_ref_schol_title_trgm_idx ON student_referrals USING gin (scholarship_title gin_trgm_ops);",
      "CREATE INDEX IF NOT EXISTS student_ref_status_trgm_idx ON student_referrals USING gin (status gin_trgm_ops);",

      // Composite B-tree indexes for filtered/ordered pagination
      "CREATE INDEX IF NOT EXISTS institutes_status_active_created_idx ON institutes (validation_status, is_active, created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS student_sub_validated_created_idx ON student_submissions (is_validated, created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS student_sub_email_idx ON student_submissions (email);",
      "CREATE INDEX IF NOT EXISTS courses_inst_active_created_idx ON courses (institute_id, is_active, created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS courses_master_active_idx ON courses (master_course_id, is_active);",
      "CREATE INDEX IF NOT EXISTS inst_depts_inst_parent_name_idx ON institute_departments (institute_id, parent_department_id, name);",
      "CREATE INDEX IF NOT EXISTS inst_members_inst_created_idx ON institute_members (institute_id, created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS inst_invitations_inst_created_idx ON institute_invitations (institute_id, created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS inst_roles_inst_created_idx ON institute_roles (institute_id, created_at ASC, id ASC);",
      "CREATE INDEX IF NOT EXISTS scholarships_pub_created_idx ON scholarships (is_published, created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS student_ref_inst_referred_idx ON student_referrals (institute_id, referred_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS student_ref_student_referred_idx ON student_referrals (student_id, referred_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS a2a_staff_created_idx ON a2a_staff_members (created_at DESC, id DESC);",
      "CREATE INDEX IF NOT EXISTS a2a_invitations_created_idx ON a2a_staff_invitations (created_at DESC, id DESC);",
    ];

    for (const sql of statements) {
      await client.query(sql);
    }

    const res = await client.query(`
      SELECT count(*)::int AS cnt
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND (indexname LIKE '%trgm_idx' OR indexname IN (
          'institutes_status_active_created_idx',
          'student_sub_validated_created_idx',
          'student_sub_email_idx',
          'courses_inst_active_created_idx',
          'courses_master_active_idx',
          'inst_depts_inst_parent_name_idx',
          'inst_members_inst_created_idx',
          'inst_invitations_inst_created_idx',
          'inst_roles_inst_created_idx',
          'scholarships_pub_created_idx',
          'student_ref_inst_referred_idx',
          'student_ref_student_referred_idx',
          'a2a_staff_created_idx',
          'a2a_invitations_created_idx'
        ));
    `);

    console.log(
      `Search & pagination indexes applied successfully. Verified index count: ${res.rows[0]?.cnt} (expected ${statements.length}).`,
    );
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
