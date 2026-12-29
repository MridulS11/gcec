-- ============================================================================
-- GCEC Row-Level Security (RLS) Policy Migration — All 37 Public Tables
-- Role model:
--   - anon / authenticated / PUBLIC: ZERO grants, deny-all.
--   - gcec_app: dedicated non-bypass role (NOBYPASSRLS) scoped by SET LOCAL
--     session GUCs (app.mode, app.portal, app.user_email, app.user_id,
--     app.institute_id) via private `rls.*` SECURITY INVOKER helpers.
-- Idempotent: safe to re-run.
-- ============================================================================

-- 1. Create private non-exposed `rls` schema
CREATE SCHEMA IF NOT EXISTS rls;
REVOKE ALL ON SCHEMA rls FROM PUBLIC;

-- 2. Create non-bypass application role `gcec_app` (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gcec_app') THEN
    CREATE ROLE gcec_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

-- Allow the admin `postgres` role to SET LOCAL ROLE gcec_app for verification
GRANT gcec_app TO postgres;

-- 3. Ensure anon / authenticated / PUBLIC have zero table/sequence grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA rls FROM anon;
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA rls FROM authenticated;
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
  END IF;
END
$$;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;

-- Grant schema, table, and sequence privileges strictly to `gcec_app`
GRANT USAGE ON SCHEMA public TO gcec_app;
GRANT USAGE ON SCHEMA rls TO gcec_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gcec_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gcec_app;

-- 4. Private SECURITY INVOKER helper functions (transaction-local GUC readers)
CREATE OR REPLACE FUNCTION rls.mode()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT COALESCE(NULLIF(current_setting('app.mode', true), ''), '');
$$;

CREATE OR REPLACE FUNCTION rls.portal()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT COALESCE(NULLIF(current_setting('app.portal', true), ''), '');
$$;

CREATE OR REPLACE FUNCTION rls.user_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT lower(trim(COALESCE(NULLIF(current_setting('app.user_email', true), ''), '')));
$$;

CREATE OR REPLACE FUNCTION rls.user_id()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT CASE
    WHEN COALESCE(current_setting('app.user_id', true), '') ~ '^\d+$'
      THEN current_setting('app.user_id', true)::integer
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION rls.institute_id()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT CASE
    WHEN COALESCE(current_setting('app.institute_id', true), '') ~ '^\d+$'
      THEN current_setting('app.institute_id', true)::integer
    ELSE NULL
  END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA rls FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA rls TO gcec_app;

-- Cycle-breaking internal lookup helpers in private non-exposed `rls` schema.
-- Always check caller's own session GUCs inside the body and lock search_path.
CREATE OR REPLACE FUNCTION rls.is_student_referred_to_current_institute(p_student_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT rls.mode() = 'user'
    AND rls.portal() = 'INSTITUTE'
    AND rls.institute_id() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.student_referrals sr
      WHERE sr.student_id = p_student_id
        AND sr.institute_id = rls.institute_id()
    );
$$;

CREATE OR REPLACE FUNCTION rls.is_current_student_submission(p_student_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT rls.mode() = 'user'
    AND rls.portal() = 'STUDENT'
    AND rls.user_email() <> ''
    AND EXISTS (
      SELECT 1 FROM public.student_submissions ss
      WHERE ss.id = p_student_id
        AND lower(trim(ss.email)) = rls.user_email()
    );
$$;

REVOKE ALL ON FUNCTION rls.is_student_referred_to_current_institute(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION rls.is_current_student_submission(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rls.is_student_referred_to_current_institute(integer) TO gcec_app;
GRANT EXECUTE ON FUNCTION rls.is_current_student_submission(integer) TO gcec_app;

-- 5. Enable & FORCE RLS on all 37 public tables
DO $$
DECLARE
  t text;
  all_tables text[] := ARRAY[
    -- Group A: Internal Auth & Security (7)
    'users',
    'sessions',
    'otp_tokens',
    'totp_setup_challenges',
    'totp_login_challenges',
    'password_reset_challenges',
    'idempotency_keys',
    'auth_rate_limits',
    'captcha_used_nonces',
    -- Group B: Catalog & Scholarships (4)
    'master_courses',
    'scholarships',
    'scholarship_schemes',
    'cms_pages',
    -- Group C: Student & Referral Records (2)
    'student_submissions',
    'student_referrals',
    -- Group D: Institute Tenant Tables (10)
    'institutes',
    'courses',
    'course_subjects',
    'institute_departments',
    'institute_roles',
    'institute_activities',
    'institute_id_counters',
    'institute_members',
    'institute_invitations',
    'institute_join_requests',
    -- Group E: A2A Admin Tables (5)
    'a2a_departments',
    'a2a_roles',
    'a2a_activities',
    'a2a_staff_members',
    'a2a_staff_invitations',
    -- Group F: Legacy / Secondary Portal Tables (9)
    'applications',
    'application_documents',
    'application_status_history',
    'acceptances',
    'scholar_onboarding',
    'alumni_profiles',
    'grievances',
    'department_memberships',
    'audit_logs'
  ];
BEGIN
  FOREACH t IN ARRAY all_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', t);
  END LOOP;
END
$$;

-- Helper: drop existing policies on public tables managed by this script
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname LIKE 'gcec_%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END
$$;

-- ============================================================================
-- Group A — Internal Auth & Security Tables (7): strictly auth_system only
-- ============================================================================
DO $$
DECLARE
  t text;
  auth_tables text[] := ARRAY[
    'users',
    'sessions',
    'otp_tokens',
    'totp_setup_challenges',
    'totp_login_challenges',
    'password_reset_challenges',
    'idempotency_keys',
    'auth_rate_limits',
    'captcha_used_nonces'
  ];
BEGIN
  FOREACH t IN ARRAY auth_tables LOOP
    EXECUTE format(
      'CREATE POLICY gcec_%s_auth_system_all ON public.%I
         FOR ALL TO gcec_app
         USING (rls.mode() = ''auth_system'')
         WITH CHECK (rls.mode() = ''auth_system'');',
      t, t
    );
  END LOOP;
END
$$;

-- ============================================================================
-- Group B — Catalog & Scholarships (4)
-- ============================================================================

-- master_courses
CREATE POLICY gcec_master_courses_select ON public.master_courses
  FOR SELECT TO gcec_app
  USING (rls.mode() IN ('public_read', 'user'));

CREATE POLICY gcec_master_courses_insert ON public.master_courses
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_master_courses_update ON public.master_courses
  FOR UPDATE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A')
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_master_courses_delete ON public.master_courses
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- scholarships
CREATE POLICY gcec_scholarships_select ON public.scholarships
  FOR SELECT TO gcec_app
  USING (
    (rls.mode() = 'user' AND rls.portal() = 'A2A')
    OR (
      is_published = true
      AND (
        rls.mode() = 'public_read'
        OR (rls.mode() = 'user' AND rls.portal() IN ('STUDENT', 'INSTITUTE'))
      )
    )
  );

CREATE POLICY gcec_scholarships_insert ON public.scholarships
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_scholarships_update ON public.scholarships
  FOR UPDATE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A')
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_scholarships_delete ON public.scholarships
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- scholarship_schemes
CREATE POLICY gcec_scholarship_schemes_select ON public.scholarship_schemes
  FOR SELECT TO gcec_app
  USING (
    (rls.mode() = 'user' AND rls.portal() = 'A2A')
    OR (
      is_published = true
      AND (
        rls.mode() = 'public_read'
        OR (rls.mode() = 'user' AND rls.portal() IN ('STUDENT', 'INSTITUTE'))
      )
    )
  );

CREATE POLICY gcec_scholarship_schemes_insert ON public.scholarship_schemes
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_scholarship_schemes_update ON public.scholarship_schemes
  FOR UPDATE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A')
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_scholarship_schemes_delete ON public.scholarship_schemes
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- cms_pages
CREATE POLICY gcec_cms_pages_select ON public.cms_pages
  FOR SELECT TO gcec_app
  USING (
    (rls.mode() = 'user' AND rls.portal() = 'A2A')
    OR (
      workflow_state = 'PUBLISHED'
      AND rls.mode() IN ('public_read', 'user')
    )
  );

CREATE POLICY gcec_cms_pages_insert ON public.cms_pages
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_cms_pages_update ON public.cms_pages
  FOR UPDATE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A')
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_cms_pages_delete ON public.cms_pages
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- ============================================================================
-- Group C — Student & Referral Records (2)
-- ============================================================================

-- student_submissions
CREATE POLICY gcec_student_submissions_select ON public.student_submissions
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND lower(trim(email)) = rls.user_email())
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND (
          referred_institute_id = rls.institute_id()
          OR rls.is_student_referred_to_current_institute(id)
        )
      )
    )
  );

CREATE POLICY gcec_student_submissions_insert ON public.student_submissions
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user'
    AND rls.portal() = 'STUDENT'
    AND lower(trim(email)) = rls.user_email()
  );

CREATE POLICY gcec_student_submissions_update ON public.student_submissions
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND lower(trim(email)) = rls.user_email())
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND lower(trim(email)) = rls.user_email())
    )
  );

CREATE POLICY gcec_student_submissions_delete ON public.student_submissions
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- student_referrals
CREATE POLICY gcec_student_referrals_select ON public.student_referrals
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
      OR (
        rls.portal() = 'STUDENT'
        AND rls.is_current_student_submission(student_id)
      )
    )
  );

CREATE POLICY gcec_student_referrals_insert ON public.student_referrals
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_student_referrals_update ON public.student_referrals
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
      OR (
        rls.portal() = 'STUDENT'
        AND rls.is_current_student_submission(student_id)
      )
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
      OR (
        rls.portal() = 'STUDENT'
        AND rls.is_current_student_submission(student_id)
      )
    )
  );

CREATE POLICY gcec_student_referrals_delete ON public.student_referrals
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- ============================================================================
-- Group D — Institute Tenant Tables (10)
-- ============================================================================

-- institutes
CREATE POLICY gcec_institutes_select ON public.institutes
  FOR SELECT TO gcec_app
  USING (
    (rls.mode() = 'user' AND rls.portal() = 'A2A')
    OR (
      rls.mode() = 'user'
      AND rls.portal() = 'INSTITUTE'
      AND (
        (rls.institute_id() IS NOT NULL AND id = rls.institute_id())
        OR lower(trim(COALESCE(owner_email, ''))) = rls.user_email()
      )
    )
    OR (
      validation_status = 'VALIDATED'
      AND is_active = true
      AND rls.mode() IN ('public_read', 'user')
    )
  );

CREATE POLICY gcec_institutes_insert ON public.institutes
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND lower(trim(COALESCE(owner_email, ''))) = rls.user_email()
      )
    )
  );

CREATE POLICY gcec_institutes_update ON public.institutes
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND id = rls.institute_id()
      )
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND id = rls.institute_id()
      )
    )
  );

CREATE POLICY gcec_institutes_delete ON public.institutes
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- courses
CREATE POLICY gcec_courses_select ON public.courses
  FOR SELECT TO gcec_app
  USING (
    (rls.mode() = 'user' AND rls.portal() = 'A2A')
    OR (
      rls.mode() = 'user'
      AND rls.portal() = 'INSTITUTE'
      AND rls.institute_id() IS NOT NULL
      AND institute_id = rls.institute_id()
    )
    OR (
      (rls.mode() = 'public_read' OR (rls.mode() = 'user' AND rls.portal() = 'STUDENT'))
      AND EXISTS (
        SELECT 1 FROM public.institutes i
        WHERE i.id = courses.institute_id
          AND i.validation_status = 'VALIDATED'
          AND i.is_active = true
      )
    )
  );

CREATE POLICY gcec_courses_write ON public.courses
  FOR ALL TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  );

-- course_subjects
CREATE POLICY gcec_course_subjects_select ON public.course_subjects
  FOR SELECT TO gcec_app
  USING (
    (rls.mode() = 'user' AND rls.portal() = 'A2A')
    OR (
      rls.mode() = 'user'
      AND rls.portal() = 'INSTITUTE'
      AND rls.institute_id() IS NOT NULL
      AND institute_id = rls.institute_id()
    )
    OR (
      (rls.mode() = 'public_read' OR (rls.mode() = 'user' AND rls.portal() = 'STUDENT'))
      AND EXISTS (
        SELECT 1 FROM public.institutes i
        WHERE i.id = course_subjects.institute_id
          AND i.validation_status = 'VALIDATED'
          AND i.is_active = true
      )
    )
  );

CREATE POLICY gcec_course_subjects_write ON public.course_subjects
  FOR ALL TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  );

-- Tenant-strict tables: institute_departments, institute_roles, institute_activities, institute_id_counters
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'institute_departments',
    'institute_roles',
    'institute_activities',
    'institute_id_counters'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format(
      'CREATE POLICY gcec_%s_all ON public.%I
         FOR ALL TO gcec_app
         USING (
           rls.mode() = ''user'' AND (
             rls.portal() = ''A2A''
             OR (
               rls.portal() = ''INSTITUTE''
               AND rls.institute_id() IS NOT NULL
               AND institute_id = rls.institute_id()
             )
           )
         )
         WITH CHECK (
           rls.mode() = ''user'' AND (
             rls.portal() = ''A2A''
             OR (
               rls.portal() = ''INSTITUTE''
               AND rls.institute_id() IS NOT NULL
               AND institute_id = rls.institute_id()
             )
           )
         );',
      t, t
    );
  END LOOP;
END
$$;

-- institute_members
CREATE POLICY gcec_institute_members_select ON public.institute_members
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND (
          (rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
          OR lower(trim(email)) = rls.user_email()
        )
      )
    )
  );

CREATE POLICY gcec_institute_members_insert ON public.institute_members
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND (
          (rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
          OR (
            is_creator = true
            AND lower(trim(email)) = rls.user_email()
            AND EXISTS (
              SELECT 1 FROM public.institutes i
              WHERE i.id = institute_id
                AND lower(trim(COALESCE(i.owner_email, ''))) = rls.user_email()
            )
          )
        )
      )
    )
  );

CREATE POLICY gcec_institute_members_update ON public.institute_members
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  );

CREATE POLICY gcec_institute_members_delete ON public.institute_members
  FOR DELETE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  );

-- institute_invitations
CREATE POLICY gcec_institute_invitations_select ON public.institute_invitations
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND (
          (rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
          OR lower(trim(invited_email)) = rls.user_email()
        )
      )
    )
  );

CREATE POLICY gcec_institute_invitations_insert ON public.institute_invitations
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  );

CREATE POLICY gcec_institute_invitations_update ON public.institute_invitations
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND (
          (rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
          OR (
            lower(trim(invited_email)) = rls.user_email()
            AND status = 'PENDING'
          )
        )
      )
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND (
          (rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
          OR (
            lower(trim(invited_email)) = rls.user_email()
            AND status IN ('ACCEPTED', 'REJECTED')
          )
        )
      )
    )
  );

-- VULN-25: Prevent invitees from altering privilege/scope columns on UPDATE
CREATE OR REPLACE FUNCTION rls.guard_institute_invitation_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'gcec_app'
     AND rls.mode() = 'user'
     AND rls.portal() = 'INSTITUTE'
     AND NOT (rls.institute_id() IS NOT NULL AND OLD.institute_id = rls.institute_id())
  THEN
    IF OLD.status <> 'PENDING' OR NEW.status NOT IN ('ACCEPTED', 'REJECTED') THEN
      RAISE EXCEPTION 'Invitees may only accept or reject pending invitations'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.institute_id IS DISTINCT FROM OLD.institute_id
       OR NEW.department_id IS DISTINCT FROM OLD.department_id
       OR NEW.role_id IS DISTINCT FROM OLD.role_id
       OR NEW.role_name IS DISTINCT FROM OLD.role_name
       OR NEW.has_custom_access IS DISTINCT FROM OLD.has_custom_access
       OR NEW.invited_email IS DISTINCT FROM OLD.invited_email
       OR NEW.designation IS DISTINCT FROM OLD.designation
       OR NEW.access_level IS DISTINCT FROM OLD.access_level
       OR NEW.permissions IS DISTINCT FROM OLD.permissions
       OR NEW.scoped_department_ids IS DISTINCT FROM OLD.scoped_department_ids
       OR NEW.invited_by_email IS DISTINCT FROM OLD.invited_by_email
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'Invitees may only update invitation status and responded_at'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION rls.guard_institute_invitation_update() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rls.guard_institute_invitation_update() TO gcec_app;

DROP TRIGGER IF EXISTS trg_guard_institute_invitation_update ON public.institute_invitations;
CREATE TRIGGER trg_guard_institute_invitation_update
  BEFORE UPDATE ON public.institute_invitations
  FOR EACH ROW
  EXECUTE FUNCTION rls.guard_institute_invitation_update();

CREATE POLICY gcec_institute_invitations_delete ON public.institute_invitations
  FOR DELETE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  );

-- institute_join_requests
CREATE POLICY gcec_institute_join_requests_select ON public.institute_join_requests
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND (
          (rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
          OR lower(trim(applicant_email)) = rls.user_email()
        )
      )
    )
  );

CREATE POLICY gcec_institute_join_requests_insert ON public.institute_join_requests
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user'
    AND rls.portal() = 'INSTITUTE'
    AND lower(trim(applicant_email)) = rls.user_email()
  );

CREATE POLICY gcec_institute_join_requests_update ON public.institute_join_requests
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND institute_id = rls.institute_id()
      )
    )
  );

CREATE POLICY gcec_institute_join_requests_delete ON public.institute_join_requests
  FOR DELETE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'INSTITUTE'
        AND lower(trim(applicant_email)) = rls.user_email()
      )
    )
  );

-- ============================================================================
-- Group E — A2A Admin Tables (5)
-- ============================================================================
DO $$
DECLARE
  t text;
  a2a_only text[] := ARRAY['a2a_departments', 'a2a_roles', 'a2a_activities'];
BEGIN
  FOREACH t IN ARRAY a2a_only LOOP
    EXECUTE format(
      'CREATE POLICY gcec_%s_a2a_all ON public.%I
         FOR ALL TO gcec_app
         USING (rls.mode() = ''user'' AND rls.portal() = ''A2A'')
         WITH CHECK (rls.mode() = ''user'' AND rls.portal() = ''A2A'');',
      t, t
    );
  END LOOP;
END
$$;

-- a2a_staff_members (A2A portal + auth_system SELECT for invite-only check)
CREATE POLICY gcec_a2a_staff_members_select ON public.a2a_staff_members
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'auth_system'
    OR (rls.mode() = 'user' AND rls.portal() = 'A2A')
  );

CREATE POLICY gcec_a2a_staff_members_write ON public.a2a_staff_members
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_a2a_staff_members_update ON public.a2a_staff_members
  FOR UPDATE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A')
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_a2a_staff_members_delete ON public.a2a_staff_members
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- a2a_staff_invitations (A2A portal + auth_system SELECT for invite-only check)
CREATE POLICY gcec_a2a_staff_invitations_select ON public.a2a_staff_invitations
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'auth_system'
    OR (rls.mode() = 'user' AND rls.portal() = 'A2A')
  );

CREATE POLICY gcec_a2a_staff_invitations_insert ON public.a2a_staff_invitations
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_a2a_staff_invitations_update ON public.a2a_staff_invitations
  FOR UPDATE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A')
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_a2a_staff_invitations_delete ON public.a2a_staff_invitations
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- ============================================================================
-- Group F — Legacy / Secondary Portal Tables (9)
-- ============================================================================

-- applications
CREATE POLICY gcec_applications_select ON public.applications
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND user_id = rls.user_id())
      OR (
        rls.portal() = 'INSTITUTE'
        AND rls.institute_id() IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.acceptances a
          WHERE a.application_id = applications.id
            AND a.institute_id = rls.institute_id()
        )
      )
    )
  );

CREATE POLICY gcec_applications_insert ON public.applications
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  );

CREATE POLICY gcec_applications_update ON public.applications
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  );

CREATE POLICY gcec_applications_delete ON public.applications
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- application_documents
CREATE POLICY gcec_application_documents_select ON public.application_documents
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR EXISTS (
        SELECT 1 FROM public.applications app
        WHERE app.id = application_documents.application_id
          AND (
            (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND app.user_id = rls.user_id())
            OR (
              rls.portal() = 'INSTITUTE'
              AND rls.institute_id() IS NOT NULL
              AND EXISTS (
                SELECT 1 FROM public.acceptances a
                WHERE a.application_id = app.id
                  AND a.institute_id = rls.institute_id()
              )
            )
          )
      )
    )
  );

CREATE POLICY gcec_application_documents_write ON public.application_documents
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'STUDENT'
        AND rls.user_id() IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.applications app
          WHERE app.id = application_documents.application_id
            AND app.user_id = rls.user_id()
        )
      )
    )
  );

CREATE POLICY gcec_application_documents_delete ON public.application_documents
  FOR DELETE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (
        rls.portal() = 'STUDENT'
        AND rls.user_id() IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.applications app
          WHERE app.id = application_documents.application_id
            AND app.user_id = rls.user_id()
        )
      )
    )
  );

-- application_status_history
CREATE POLICY gcec_application_status_history_select ON public.application_status_history
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR EXISTS (
        SELECT 1 FROM public.applications app
        WHERE app.id = application_status_history.application_id
          AND (
            (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND app.user_id = rls.user_id())
            OR (
              rls.portal() = 'INSTITUTE'
              AND rls.institute_id() IS NOT NULL
              AND EXISTS (
                SELECT 1 FROM public.acceptances a
                WHERE a.application_id = app.id
                  AND a.institute_id = rls.institute_id()
              )
            )
          )
      )
    )
  );

CREATE POLICY gcec_application_status_history_insert ON public.application_status_history
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() = 'user' AND rls.portal() IN ('A2A', 'INSTITUTE'));

-- acceptances
CREATE POLICY gcec_acceptances_select ON public.acceptances
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
      OR (
        rls.portal() = 'STUDENT'
        AND rls.user_id() IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.applications app
          WHERE app.id = acceptances.application_id
            AND app.user_id = rls.user_id()
        )
      )
    )
  );

CREATE POLICY gcec_acceptances_write ON public.acceptances
  FOR ALL TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
    )
  );

-- scholar_onboarding
CREATE POLICY gcec_scholar_onboarding_select ON public.scholar_onboarding
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR EXISTS (
        SELECT 1 FROM public.acceptances a
        WHERE a.id = scholar_onboarding.acceptance_id
          AND (
            (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND a.institute_id = rls.institute_id())
            OR (
              rls.portal() = 'STUDENT'
              AND rls.user_id() IS NOT NULL
              AND EXISTS (
                SELECT 1 FROM public.applications app
                WHERE app.id = a.application_id
                  AND app.user_id = rls.user_id()
              )
            )
          )
      )
    )
  );

CREATE POLICY gcec_scholar_onboarding_write ON public.scholar_onboarding
  FOR ALL TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A')
  WITH CHECK (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- alumni_profiles
CREATE POLICY gcec_alumni_profiles_select ON public.alumni_profiles
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND user_id = rls.user_id())
      OR (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
    )
  );

CREATE POLICY gcec_alumni_profiles_write ON public.alumni_profiles
  FOR ALL TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'STUDENT' AND rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  );

-- grievances
CREATE POLICY gcec_grievances_select ON public.grievances
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  );

CREATE POLICY gcec_grievances_insert ON public.grievances
  FOR INSERT TO gcec_app
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  );

CREATE POLICY gcec_grievances_update ON public.grievances
  FOR UPDATE TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.user_id() IS NOT NULL AND user_id = rls.user_id())
    )
  );

CREATE POLICY gcec_grievances_delete ON public.grievances
  FOR DELETE TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

-- department_memberships
CREATE POLICY gcec_department_memberships_select ON public.department_memberships
  FOR SELECT TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.user_id() IS NOT NULL AND user_id = rls.user_id())
      OR (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
    )
  );

CREATE POLICY gcec_department_memberships_write ON public.department_memberships
  FOR ALL TO gcec_app
  USING (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
    )
  )
  WITH CHECK (
    rls.mode() = 'user' AND (
      rls.portal() = 'A2A'
      OR (rls.portal() = 'INSTITUTE' AND rls.institute_id() IS NOT NULL AND institute_id = rls.institute_id())
    )
  );

-- audit_logs (append-only; SELECT strictly A2A)
CREATE POLICY gcec_audit_logs_select ON public.audit_logs
  FOR SELECT TO gcec_app
  USING (rls.mode() = 'user' AND rls.portal() = 'A2A');

CREATE POLICY gcec_audit_logs_insert ON public.audit_logs
  FOR INSERT TO gcec_app
  WITH CHECK (rls.mode() IN ('auth_system', 'user'));
