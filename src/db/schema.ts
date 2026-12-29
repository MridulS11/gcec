import { sql } from "drizzle-orm";
import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// ============================================================================
// 1. Identity, RBAC & Department-Level Control (A2A & Institutes)
// ============================================================================

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    userCategory: text("user_category").notNull(), // APPLICANT | ALUMNI | A2A_STAFF | INSTITUTE_STAFF
    phone: text("phone"),
    isEmailVerified: boolean("is_email_verified").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    totpSecretEncrypted: text("totp_secret_encrypted"),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    totpEnrolledAt: timestamp("totp_enrolled_at", { withTimezone: true }),
    totpLastUsedStep: integer("totp_last_used_step"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_category_idx").on(t.email, t.userCategory)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationType: text("organization_type"), // A2A | INSTITUTE | null
    organizationId: integer("organization_id"),
    departmentId: integer("department_id"),
    role: text("role").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const passwordResetChallenges = pgTable(
  "password_reset_challenges",
  {
    jti: text("jti").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    userCategory: text("user_category").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pw_reset_challenges_user_idx").on(t.userId)],
);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    key: text("key").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idempotency_keys_exp_idx").on(t.expiresAt)],
);

export const otpTokens = pgTable(
  "otp_tokens",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    otpHash: text("otp_hash").notNull(),
    purpose: text("purpose").notNull(), // STUDENT:LOGIN | STUDENT:SIGNUP | ...
    attempts: integer("attempts").notNull().default(0),
    used: boolean("used").notNull().default(false),
    metadata: jsonb("metadata").notNull().default({}),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("otp_email_idx").on(t.email)],
);

export const totpSetupChallenges = pgTable(
  "totp_setup_challenges",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    secretEncrypted: text("secret_encrypted").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("totp_setup_challenges_user_idx").on(t.userId),
    index("totp_setup_challenges_expires_idx").on(t.expiresAt),
  ],
);

export const totpLoginChallenges = pgTable(
  "totp_login_challenges",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attempts: integer("attempts").notNull().default(0),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("totp_login_challenges_user_idx").on(t.userId),
    index("totp_login_challenges_expires_idx").on(t.expiresAt),
  ],
);

export const authRateLimits = pgTable(
  "auth_rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    windowStart: timestamp("window_start", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("auth_rate_limits_updated_idx").on(t.updatedAt)],
);

export const captchaUsedNonces = pgTable(
  "captcha_used_nonces",
  {
    nonce: text("nonce").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("captcha_used_nonces_expires_idx").on(t.expiresAt)],
);

export const a2aDepartments = pgTable(
  "a2a_departments",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(), // e.g., SCHEME, MISSION, HQ_SCRUTINY, ZONAL, FINANCE, GRIEVANCE, ALUMNI, CMS
    name: text("name").notNull(),
    regionOrCountryScope: text("region_or_country_scope"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("a2a_departments_code_idx").on(t.code)],
);

// ============================================================================
// 2. Institutes, Institute Departments, Courses & Atomic ID Counters
// ============================================================================

export const institutes = pgTable(
  "institutes",
  {
    id: serial("id").primaryKey(),
    instituteCode: text("institute_code").notNull(), // e.g., PC-USCASA-26
    shortTag: text("short_tag").notNull(), // e.g., PC
    name: text("name").notNull(),
    ownerEmail: text("owner_email"),
    officialName: text("official_name"),
    registrarPhone: text("registrar_phone"),
    website: text("website"),
    address: text("address"),
    country: text("country"),
    state: text("state"),
    city: text("city"),
    pincode: text("pincode"),
    countryCode: text("country_code").notNull(), // US
    stateCode: text("state_code").notNull(), // CA
    cityCode: text("city_code").notNull(), // SA
    academicYear: integer("academic_year").notNull(), // 26
    validationStatus: text("validation_status").notNull().default("PENDING_VALIDATION"), // PENDING_VALIDATION | VALIDATED | REJECTED
    reviewRequired: boolean("review_required").notNull().default(false),
    reviewComment: text("review_comment"),
    reviewMarkedAt: timestamp("review_marked_at", { withTimezone: true }),
    documents: jsonb("documents").notNull().default([]), // [{ name, sizeBytes, mimeType, url }]
    photoUrl: text("photo_url"),
    description: text("description"),
    customSections: jsonb("custom_sections").notNull().default([]),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("institutes_code_idx").on(t.instituteCode),
    uniqueIndex("institutes_tag_year_idx").on(t.shortTag, t.academicYear),
    uniqueIndex("institutes_owner_email_unique_idx")
      .on(t.ownerEmail)
      .where(sql`${t.ownerEmail} IS NOT NULL`),
    index("institutes_status_active_created_idx").on(
      t.validationStatus,
      t.isActive,
      t.createdAt,
      t.id,
    ),
  ],
);

export const instituteDepartments = pgTable(
  "institute_departments",
  {
    id: serial("id").primaryKey(),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    parentDepartmentId: integer("parent_department_id"),
    code: text("code").notNull(), // e.g., AI_CS, ADMIN_VC, ISA
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("inst_dept_unique_idx").on(t.instituteId, t.code),
    index("inst_depts_inst_parent_name_idx").on(
      t.instituteId,
      t.parentDepartmentId,
      t.name,
    ),
  ],
);

export const departmentMemberships = pgTable(
  "department_memberships",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationType: text("organization_type").notNull(), // A2A | INSTITUTE
    a2aDepartmentId: integer("a2a_department_id").references(() => a2aDepartments.id, {
      onDelete: "cascade",
    }),
    instituteId: integer("institute_id").references(() => institutes.id, {
      onDelete: "cascade",
    }),
    instituteDepartmentId: integer("institute_department_id").references(
      () => instituteDepartments.id,
      { onDelete: "cascade" },
    ),
    role: text("role").notNull(), // VC | HOD | COORDINATOR | ISA | MISSION_OFFICER | HQ_OFFICER | ZONAL_OFFICER | CMS_CREATOR | CMS_MODERATOR | CMS_APPROVER
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("dept_memberships_user_idx").on(t.userId)],
);

export const masterCourses = pgTable(
  "master_courses",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    level: text("level").notNull().default("UNDERGRADUATE"), // UNDERGRADUATE | POSTGRADUATE | DIPLOMA | DOCTORAL
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("master_courses_code_idx").on(t.code)],
);

export const courses = pgTable(
  "courses",
  {
    id: serial("id").primaryKey(),
    courseId: text("course_id").notNull(), // e.g., PC-BEAI-26
    courseCode: text("course_code").notNull(), // e.g., BEAI
    title: text("title").notNull(),
    masterCourseId: integer("master_course_id").references(
      () => masterCourses.id,
      { onDelete: "set null" },
    ),
    hasSpecialization: boolean("has_specialization").notNull().default(false),
    specializationName: text("specialization_name"),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    instituteDepartmentId: integer("institute_department_id")
      .notNull()
      .references(() => instituteDepartments.id, { onDelete: "restrict" }),
    academicYear: integer("academic_year").notNull(),
    startYear: integer("start_year").notNull().default(2026),
    durationYears: integer("duration_years").notNull().default(4),
    termType: text("term_type").notNull().default("SEMESTER"), // SEMESTER | TRIMESTER
    feeAmount: doublePrecision("fee_amount"),
    feeCurrency: text("fee_currency").notNull().default("USD"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("courses_course_id_idx").on(t.courseId),
    index("courses_inst_active_created_idx").on(
      t.instituteId,
      t.isActive,
      t.createdAt,
      t.id,
    ),
    index("courses_master_active_idx").on(t.masterCourseId, t.isActive),
  ],
);

export const courseSubjects = pgTable(
  "course_subjects",
  {
    id: serial("id").primaryKey(),
    courseId: integer("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    yearNumber: integer("year_number").notNull(), // 1 .. course.durationYears
    termNumber: integer("term_number").notNull(), // 1..2 (SEMESTER) or 1..3 (TRIMESTER)
    subjectCode: text("subject_code"),
    subjectName: text("subject_name").notNull(),
    credits: integer("credits").notNull().default(3),
    weeklyTheoryCount: integer("weekly_theory_count").notNull().default(3),
    weeklyLabCount: integer("weekly_lab_count").notNull().default(0),
    topics: jsonb("topics").notNull().default([]), // string[]
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("course_subjects_course_idx").on(t.courseId)],
);

/**
 * Atomic per-institute counter for Acceptance IDs (26-BEAI-PC-000001).
 * Shared across all courses within an institute.
 */
export const instituteIdCounters = pgTable(
  "institute_id_counters",
  {
    id: serial("id").primaryKey(),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    academicYear: integer("academic_year").notNull(),
    lastVal: integer("last_val").notNull().default(0),
  },
  (t) => [uniqueIndex("inst_counter_unique_idx").on(t.instituteId, t.academicYear)],
);

// ============================================================================
// 3. Scholarship Schemes & Applications (with Save as Draft)
// ============================================================================

export const scholarshipSchemes = pgTable(
  "scholarship_schemes",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    eligibilityRules: jsonb("eligibility_rules").notNull().default({}),
    isPublished: boolean("is_published").notNull().default(false),
    createdByUserId: integer("created_by_user_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("schemes_code_idx").on(t.code)],
);

export const applications = pgTable(
  "applications",
  {
    id: serial("id").primaryKey(),
    applicantId: text("applicant_id"), // Assigned on submission: 26-BEAI-000001
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    schemeId: integer("scheme_id")
      .notNull()
      .references(() => scholarshipSchemes.id),
    preferredCourseId: integer("preferred_course_id").references(() => courses.id),
    status: text("status").notNull().default("DRAFT"), // DRAFT | SUBMITTED | MISSION_APPROVED | SCHOLAR_ACCEPTED | HQ_FORWARDED | DEPT_CLARIFICATION | ADMITTED | REJECTED
    draftPayload: jsonb("draft_payload").notNull().default({}),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("applications_applicant_id_idx").on(t.applicantId),
    index("applications_user_idx").on(t.userId),
  ],
);

export const applicationDocuments = pgTable("application_documents", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id")
    .notNull()
    .references(() => applications.id, { onDelete: "cascade" }),
  documentType: text("document_type").notNull(),
  storageKey: text("storage_key").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const applicationStatusHistory = pgTable("application_status_history", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id")
    .notNull()
    .references(() => applications.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  actorUserId: integer("actor_user_id").references(() => users.id),
  remarks: text("remarks"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 4. Screening, University Scrutiny, Acceptance & Onboarding
// ============================================================================

export const acceptances = pgTable(
  "acceptances",
  {
    id: serial("id").primaryKey(),
    acceptanceId: text("acceptance_id").notNull(), // 26-BEAI-PC-000001
    applicationId: integer("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id),
    courseId: integer("course_id")
      .notNull()
      .references(() => courses.id),
    approvedByUserId: integer("approved_by_user_id").references(() => users.id),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("acceptances_acceptance_id_idx").on(t.acceptanceId),
    uniqueIndex("acceptances_application_idx").on(t.applicationId),
  ],
);

export const scholarOnboarding = pgTable("scholar_onboarding", {
  id: serial("id").primaryKey(),
  acceptanceId: integer("acceptance_id")
    .notNull()
    .references(() => acceptances.id, { onDelete: "cascade" }),
  visaNumber: text("visa_number"),
  travelDetails: jsonb("travel_details").default({}),
  arrivalDate: timestamp("arrival_date", { withTimezone: true }),
  frroRegistrationNo: text("frro_registration_no"),
  zonalOfficeCode: text("zonal_office_code"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 5. Alumni & Grievance Redressal
// ============================================================================

export const alumniProfiles = pgTable("alumni_profiles", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  instituteId: integer("institute_id").references(() => institutes.id),
  courseId: integer("course_id").references(() => courses.id),
  graduationYear: integer("graduation_year"),
  countryCode: text("country_code"),
  achievements: jsonb("achievements").default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const grievances = pgTable("grievances", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  category: text("category").notNull(),
  subject: text("subject").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("OPEN"), // OPEN | PENDING | ASSIGNED | RESOLVED | CLOSED
  assignedDepartmentType: text("assigned_department_type"), // A2A | INSTITUTE
  assignedDepartmentId: integer("assigned_department_id"),
  zohoTicketId: text("zoho_ticket_id"),
  resolutionRemarks: text("resolution_remarks"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 6. Centralised CMS & Security Audit Trail
// ============================================================================

export const cmsPages = pgTable(
  "cms_pages",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    workflowState: text("workflow_state").notNull().default("DRAFT"), // DRAFT | MODERATED | APPROVED | ARCHIVED
    body: jsonb("body").notNull().default({}),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cms_pages_slug_idx").on(t.slug)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    actorUserId: integer("actor_user_id").references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    ipAddress: text("ip_address"),
    metadata: jsonb("metadata").default({}),
    archivedToStorage: boolean("archived_to_storage").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_logs_created_idx").on(t.createdAt)],
);

// ============================================================================
// 7. Student Verification & Institute Referral Records (Admin Student Section)
// ============================================================================

export const studentSubmissions = pgTable(
  "student_submissions",
  {
    id: serial("id").primaryKey(),
    applicantId: text("applicant_id").notNull(), // e.g., 26-BEAI-000001
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    photoUrl: text("photo_url"),
    isValidated: boolean("is_validated").notNull().default(false),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    reviewRequired: boolean("review_required").notNull().default(false),
    reviewComment: text("review_comment"),
    reviewMarkedAt: timestamp("review_marked_at", { withTimezone: true }),
    personalInfo: jsonb("personal_info").notNull().default({}),
    meritCredentials: jsonb("merit_credentials").notNull().default({}),
    educationalInfo: jsonb("educational_info").notNull().default({}),
    coursePreference: text("course_preference").notNull(),
    subjectPreferences: jsonb("subject_preferences").notNull().default([]),
    institutePreferences: jsonb("institute_preferences").notNull().default([]),
    appliedPreferences: jsonb("applied_preferences")
      .notNull()
      .default({ institutes: [], courses: [], scholarships: [], appliedAt: null }),
    referredInstituteId: integer("referred_institute_id").references(() => institutes.id),
    referredAt: timestamp("referred_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("student_sub_applicant_id_idx").on(t.applicantId),
    index("student_sub_validated_created_idx").on(
      t.isValidated,
      t.createdAt,
      t.id,
    ),
    uniqueIndex("student_sub_email_unique_idx").on(t.email),
  ],
);

// ============================================================================
// 8. Institute Roles, Member Invitations & Members
// ============================================================================

export const instituteRoles = pgTable(
  "institute_roles",
  {
    id: serial("id").primaryKey(),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    accessLevel: text("access_level").notNull().default("CUSTOM"), // VC_REGISTRAR | CUSTOM
    permissions: jsonb("permissions").notNull().default({}),
    scopedDepartmentIds: jsonb("scoped_department_ids").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("inst_roles_unique_idx").on(t.instituteId, t.name),
    index("inst_roles_inst_created_idx").on(t.instituteId, t.createdAt, t.id),
  ],
);

export const instituteInvitations = pgTable(
  "institute_invitations",
  {
    id: serial("id").primaryKey(),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    departmentId: integer("department_id").references(
      () => instituteDepartments.id,
      { onDelete: "set null" },
    ),
    roleId: integer("role_id").references(() => instituteRoles.id, {
      onDelete: "set null",
    }),
    roleName: text("role_name"),
    hasCustomAccess: boolean("has_custom_access").notNull().default(false),
    invitedEmail: text("invited_email").notNull(),
    designation: text("designation").notNull(),
    accessLevel: text("access_level").notNull().default("CUSTOM"), // VC_REGISTRAR | CUSTOM
    permissions: jsonb("permissions").notNull().default({}),
    scopedDepartmentIds: jsonb("scoped_department_ids").notNull().default([]),
    invitedByEmail: text("invited_by_email").notNull(),
    status: text("status").notNull().default("PENDING"), // PENDING | ACCEPTED | REJECTED
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("inst_invitations_email_idx").on(t.invitedEmail),
    index("inst_invitations_inst_created_idx").on(
      t.instituteId,
      t.createdAt,
      t.id,
    ),
  ],
);

export const instituteJoinRequests = pgTable(
  "institute_join_requests",
  {
    id: serial("id").primaryKey(),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    applicantEmail: text("applicant_email").notNull(),
    applicantName: text("applicant_name").notNull(),
    status: text("status").notNull().default("PENDING"), // PENDING | ACCEPTED | REJECTED | WITHDRAWN
    assignedDepartmentId: integer("assigned_department_id").references(
      () => instituteDepartments.id,
      { onDelete: "set null" },
    ),
    assignedRoleId: integer("assigned_role_id").references(
      () => instituteRoles.id,
      { onDelete: "set null" },
    ),
    assignedRoleName: text("assigned_role_name"),
    respondedByEmail: text("responded_by_email"),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("inst_join_requests_inst_created_idx").on(
      t.instituteId,
      t.createdAt,
      t.id,
    ),
    index("inst_join_requests_applicant_idx").on(t.applicantEmail, t.status),
  ],
);

export const instituteMembers = pgTable(
  "institute_members",
  {
    id: serial("id").primaryKey(),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    memberCode: text("member_code"),
    roleId: integer("role_id").references(() => instituteRoles.id, {
      onDelete: "set null",
    }),
    roleName: text("role_name"),
    hasCustomAccess: boolean("has_custom_access").notNull().default(false),
    email: text("email").notNull(),
    fullName: text("full_name"),
    phone: text("phone"),
    address: text("address"),
    photoUrl: text("photo_url"),
    designation: text("designation").notNull(),
    accessLevel: text("access_level").notNull().default("CUSTOM"), // SUPER_ADMIN | VC_REGISTRAR | CUSTOM
    permissions: jsonb("permissions").notNull().default({}),
    scopedDepartmentIds: jsonb("scoped_department_ids").notNull().default([]),
    isCreator: boolean("is_creator").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("inst_members_unique_idx").on(t.instituteId, t.email),
    index("inst_members_code_idx").on(t.instituteId, t.memberCode),
    index("inst_members_inst_created_idx").on(t.instituteId, t.createdAt, t.id),
  ],
);

export const instituteActivities = pgTable(
  "institute_activities",
  {
    id: serial("id").primaryKey(),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    actorEmail: text("actor_email").notNull(),
    actorName: text("actor_name"),
    actorMemberCode: text("actor_member_code"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(), // DEPARTMENT | COURSE | SUBJECT | MEMBER | INVITATION | ROLE | DOCUMENT
    entityLabel: text("entity_label").notNull(),
    departmentId: integer("department_id").references(
      () => instituteDepartments.id,
      { onDelete: "set null" },
    ),
    details: text("details"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    sessionId: text("session_id"),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("inst_activities_inst_created_idx").on(t.instituteId, t.createdAt),
    index("inst_activities_dept_idx").on(t.departmentId),
  ],
);

// ============================================================================
// 9. Published Scholarships & Multi-Institute Student Referrals
// ============================================================================

export const scholarships = pgTable(
  "scholarships",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    sponsor: text("sponsor"),
    amountType: text("amount_type").notNull().default("PERCENTAGE"), // PERCENTAGE | FLAT
    percentage: integer("percentage").notNull().default(0), // 1..100 for PERCENTAGE, 0 for FLAT
    flatAmount: doublePrecision("flat_amount"),
    flatCurrency: text("flat_currency").notNull().default("USD"),
    eligibleMasterCourseIds: jsonb("eligible_master_course_ids")
      .notNull()
      .default([]),
    eligibleInstituteIds: jsonb("eligible_institute_ids").notNull().default([]),
    isPublished: boolean("is_published").notNull().default(true),
    createdByEmail: text("created_by_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("scholarships_pub_created_idx").on(t.isPublished, t.createdAt, t.id),
  ],
);

export const studentReferrals = pgTable(
  "student_referrals",
  {
    id: serial("id").primaryKey(),
    studentId: integer("student_id")
      .notNull()
      .references(() => studentSubmissions.id, { onDelete: "cascade" }),
    instituteId: integer("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "cascade" }),
    scholarshipId: integer("scholarship_id").references(() => scholarships.id, {
      onDelete: "set null",
    }),
    courseId: integer("course_id").references(() => courses.id, {
      onDelete: "set null",
    }),
    courseCode: text("course_code"),
    courseTitle: text("course_title"),
    scholarshipTitle: text("scholarship_title"),
    scholarshipPercentage: integer("scholarship_percentage"),
    status: text("status").notNull().default("REFERRED"), // REFERRED | OFFERED | ACCEPTED | DECLINED
    referredByEmail: text("referred_by_email"),
    referredAt: timestamp("referred_at", { withTimezone: true }).notNull().defaultNow(),
    offeredAt: timestamp("offered_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("student_referrals_unique_idx").on(t.studentId, t.instituteId),
    uniqueIndex("student_referrals_single_accepted_idx")
      .on(t.studentId)
      .where(sql`${t.status} = 'ACCEPTED'`),
    index("student_referrals_inst_idx").on(t.instituteId),
    index("student_ref_inst_referred_idx").on(t.instituteId, t.referredAt, t.id),
    index("student_ref_student_referred_idx").on(
      t.studentId,
      t.referredAt,
      t.id,
    ),
  ],
);

// ============================================================================
// 10. A2A Portal RBAC (Roles, Staff, Invitations & Activity Log)
// ============================================================================

export const a2aRoles = pgTable(
  "a2a_roles",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    accessLevel: text("access_level").notNull().default("CUSTOM"), // SUPER_ADMIN | CUSTOM
    permissions: jsonb("permissions").notNull().default({}),
    scopedDepartmentIds: jsonb("scoped_department_ids").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("a2a_roles_name_idx").on(t.name)],
);

export const a2aStaffMembers = pgTable(
  "a2a_staff_members",
  {
    id: serial("id").primaryKey(),
    staffCode: text("staff_code"),
    roleId: integer("role_id").references(() => a2aRoles.id, {
      onDelete: "set null",
    }),
    roleName: text("role_name"),
    hasCustomAccess: boolean("has_custom_access").notNull().default(false),
    email: text("email").notNull(),
    fullName: text("full_name"),
    phone: text("phone"),
    address: text("address"),
    photoUrl: text("photo_url"),
    designation: text("designation").notNull(),
    accessLevel: text("access_level").notNull().default("CUSTOM"), // SUPER_ADMIN | CUSTOM
    permissions: jsonb("permissions").notNull().default({}),
    scopedDepartmentIds: jsonb("scoped_department_ids").notNull().default([]),
    isSuperAdmin: boolean("is_super_admin").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("a2a_staff_email_idx").on(t.email),
    index("a2a_staff_code_idx").on(t.staffCode),
    index("a2a_staff_created_idx").on(t.createdAt, t.id),
  ],
);

export const a2aStaffInvitations = pgTable(
  "a2a_staff_invitations",
  {
    id: serial("id").primaryKey(),
    roleId: integer("role_id").references(() => a2aRoles.id, {
      onDelete: "set null",
    }),
    roleName: text("role_name"),
    hasCustomAccess: boolean("has_custom_access").notNull().default(false),
    invitedEmail: text("invited_email").notNull(),
    designation: text("designation").notNull(),
    accessLevel: text("access_level").notNull().default("CUSTOM"), // SUPER_ADMIN | CUSTOM
    permissions: jsonb("permissions").notNull().default({}),
    scopedDepartmentIds: jsonb("scoped_department_ids").notNull().default([]),
    invitedByEmail: text("invited_by_email").notNull(),
    status: text("status").notNull().default("PENDING"), // PENDING | ACCEPTED | REJECTED | REMOVED
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("a2a_invitations_email_idx").on(t.invitedEmail),
    index("a2a_invitations_created_idx").on(t.createdAt, t.id),
  ],
);

export const a2aActivities = pgTable(
  "a2a_activities",
  {
    id: serial("id").primaryKey(),
    actorEmail: text("actor_email").notNull(),
    actorName: text("actor_name"),
    actorStaffCode: text("actor_staff_code"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(), // STUDENT | INSTITUTE | MASTER_COURSE | SCHOLARSHIP | STAFF | INVITATION | ROLE | DEPARTMENT | DOCUMENT
    entityLabel: text("entity_label").notNull(),
    departmentId: integer("department_id").references(
      () => a2aDepartments.id,
      { onDelete: "set null" },
    ),
    details: text("details"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    sessionId: text("session_id"),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("a2a_activities_created_idx").on(t.createdAt),
    index("a2a_activities_dept_idx").on(t.departmentId),
  ],
);
