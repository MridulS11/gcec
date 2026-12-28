# GCEC · A2A Scholarship Portal — Technical Context

> **Living technical reference** for the Global Cultural Exchange Council (GCEC) A2A Scholarship Portal repository. Keep this file updated whenever architecture, database schema, API routes, security mechanisms, or major UI flows change.
>
> - **Repository:** `/Users/m/.gemini/antigravity/scratch/gcec`
> - **Remotes:** `origin` (`https://github.com/MridulS11/gcec.git`), `marshmallow` (`git@github-marshmallow:MarshmallowMushroom11/gcec.git`)
> - **Latest verified HEAD before this doc:** `3945f1c` (`preview`; `main` at `3a26fbc`)

---

## 1. Project Overview & Tech Stack

A multi-portal scholarship, admissions, institute onboarding, and referral management platform connecting **Students**, **Accredited Institutes**, and the **A2A Central Authority (Admin)**.

| Layer | Technology | Version / Notes |
| --- | --- | --- |
| Framework | Next.js (App Router, Turbopack, Cache Components, Partial Prefetching) | `16.5.1` |
| UI Runtime | React / React DOM | `19.3.1` |
| Language | TypeScript | `^5` |
| Styling | Tailwind CSS v4 (`@tailwindcss/turbopack`) + OKLCH Dark Mode | `4.3.3` |
| Database & ORM | PostgreSQL (Supabase Session Pooler) + Drizzle ORM / `pg` | `drizzle-orm ^0.45.4`, `pg ^8.23.1` |
| Validation | Zod | `^4.6.7` |
| Media Storage | Cloudinary SDK (`cloudinary ^2.11.0`) — 4-copy WebP image pipeline + signed doc downloads | `gcec/<scope>/<uploaderId>/` |
| MFA / QR | Node `crypto` (AES-256-GCM + TOTP RFC 6238) + `qrcode` | `^1.5.4` |
| Linting | ESLint + `eslint-config-next` | `^10` |

### Scripts (`package.json`)
- `npm run dev` — Local development server
- `npm run build` — Production build + TypeScript typecheck (`59/59` static/partial routes)
- `npm run lint` — ESLint (`0` errors / `0` warnings expected)
- `npm run db:generate` / `db:migrate` / `db:push` / `db:studio` — Drizzle Kit commands

---

## 2. Database Architecture (`src/db/`)

### Connection, TLS & Pooler Tuning (`src/db/index.ts`, `src/db/rls.ts`)
- Hosted on PostgreSQL via Supabase Session Pooler (`pooler.supabase.com:5432`).
- Uses `max: 1` for Supabase Session Pooler (`:5432`) to avoid `MaxClientsInSessionMode` saturation under concurrent server/API requests, and `max: 5` for Supabase Transaction Pooler (`:6543`) and local Postgres.
- Enforces **verified TLS (`rejectUnauthorized: true`)** for every non-local Postgres URL (with `normalizeCaCert()` supporting PEM, escaped newlines, base64-encoded PEM, or bare DER base64 from `DATABASE_CA_CERT`).
- Exports `withDbRetry` helper for transient connection/pooler errors and `withRlsContext` (`src/db/rls.ts`) for transaction-local `app.*` GUCs (`mode`, `portal`, `user_email`, `user_id`, `institute_id`).

### Row-Level Security (RLS) (`scripts/apply-rls-policies.sql`)
- **`ENABLE` + `FORCE ROW LEVEL SECURITY`** on all **37 / 37** `public` tables with **89** explicit `TO gcec_app` policies.
- **`anon`, `authenticated`, and `PUBLIC`:** `0` table/sequence grants (strict deny-all).
- **`gcec_app` role (`NOBYPASSRLS`):** Scoped by private `rls.*` `SECURITY INVOKER` helpers (`rls.mode()`, `rls.portal()`, `rls.user_email()`, `rls.user_id()`, `rls.institute_id()`), plus two cycle-breaking `SECURITY DEFINER` helpers locked to `rls` schema with `SET search_path = ''` and caller-GUC checks (`is_student_referred_to_current_institute`, `is_current_student_submission`).
- **Wired into full API layer:** `src/db/index.ts` exports an `AsyncLocalStorage`-backed transparent `db` proxy (`src/db/rls-storage.ts`, deadlock-safe for `pool.max = 1`) so every `db.*` query inside `withRlsContext` / `withSessionRls` automatically runs on the active transaction carrying the `app.*` GUCs. All **6** auth helper libraries, both RBAC libs (`a2a-rbac`, `institute-rbac`), and all DB-backed API routes (auth, student, institute, A2A, public catalog, document proxy, image upload, invitations) now execute inside `withRlsContext`.
- **Role split (`gcec_app` vs `postgres`):** Use `gcec_app` (`NOBYPASSRLS`) for runtime `DATABASE_URL` across both `preview` and `production` (and local app dev) once `LOGIN` is enabled; reserve `postgres` (`BYPASSRLS` + DDL owner) strictly for local/CI migrations, RLS policy updates (`scripts/apply-rls-policies.mjs`), and one-time bootstrap scripts (`DATABASE_ADMIN_URL`).

### Full Schema — 37 PostgreSQL Tables (`src/db/schema.ts`)

| Domain | Tables |
| --- | --- |
| **Identity, Auth & Security** | `users` (unique on `(email, user_category)`, stores `password_hash`, `totp_secret_encrypted`, `totp_enabled`, `totp_enrolled_at`, `totp_last_used_step`), `sessions`, `otp_tokens`, `totp_setup_challenges`, `totp_login_challenges` (single-use `jti` + 5-attempt cap), `auth_rate_limits` (atomic Postgres rate-limit buckets), `captcha_used_nonces` (PoW nonce replay guard) |
| **Core Institutes & Curriculum** | `institutes` (`institute_code`, `short_tag`, `owner_email`, `country`/`state`/`city`/`pincode`, `country_code`/`state_code`/`city_code`, `validation_status`, `review_required`, `review_comment`, `review_marked_at`, `documents`, `photo_url`, `description`, `custom_sections`, `is_active`), `institute_departments` (self-referencing `parent_department_id` for sub-departments), `department_memberships`, `master_courses`, `courses` (`course_id`, `course_code`, `master_course_id`, `has_specialization`, `specialization_name`, `start_year`, `duration_years`, `term_type`, `fee_amount`, `fee_currency`, `is_active`), `course_subjects` (`year_number`, `term_number`, `subject_code`, `subject_name`, `credits`, `weekly_theory_count`, `weekly_lab_count`, `topics`), `institute_id_counters` |
| **Institute RBAC, Staff & Activity** | `institute_roles`, `institute_invitations`, `institute_join_requests`, `institute_members` (`member_code`, `photo_url`, `has_custom_access`, `access_level`, `permissions`, `scoped_department_ids`), `institute_activities` (strictly department-scoped via `department_id`) |
| **Students, Scholarships & Referrals** | `student_submissions` (`applicant_id`, `photo_url`, `is_validated`, `review_required`, `review_comment`, `review_marked_at`, `personal_info`, `merit_credentials`, `educational_info`, `applied_preferences` including `mappings`, `history`, `interestedCourses`), `scholarships` (`description`, `sponsor`, `amount_type`: `PERCENTAGE` \| `FLAT`, `percentage`, `flat_amount`, `flat_currency`, `eligible_master_course_ids`, `eligible_institute_ids`, `is_published`), `student_referrals` (`course_id`, `course_code`, `course_title`, `status`: `REFERRED` → `OFFERED` → `ACCEPTED` / `DECLINED`, `scholarship_id`, `referred_at`, `offered_at`, `accepted_at`) |
| **A2A Admin RBAC & Activity** | `a2a_departments`, `a2a_roles`, `a2a_staff_members` (`staff_code`, `photo_url`, `has_custom_access`, `access_level`, `permissions`, `scoped_department_ids`, `is_super_admin`), `a2a_staff_invitations`, `a2a_activities` (strictly department-scoped via `department_id`) |
| **Extended Platform / Legacy Domain** | `scholarship_schemes`, `applications`, `application_documents`, `application_status_history`, `acceptances`, `scholar_onboarding`, `alumni_profiles`, `grievances`, `cms_pages`, `audit_logs` |

### Key Uniqueness Indexes & Sequences
- `institutes_owner_email_unique_idx` — one institute per owner (`WHERE owner_email IS NOT NULL`)
- `student_sub_email_unique_idx` — one student profile per email
- `student_referrals_single_accepted_idx` — at most one `ACCEPTED` offer per student (`WHERE status = 'ACCEPTED'`)
- `institute_members_single_super_admin_idx` — exactly one `SUPER_ADMIN` per institute
- `a2a_staff_members_single_super_admin_idx` — exactly one A2A `SUPER_ADMIN`
- `student_applicant_id_seq` — atomic Applicant ID sequence

### Search & Pagination (`src/lib/pagination.ts`)
- All list APIs use server-side pagination (`page`, `pageSize`, `offset`, `q` search pattern) and PostgreSQL `pg_trgm` / `ilike` search indexes.
- Client components debounce search input via `src/lib/use-debounced-value.ts`.

---

## 3. Authentication, Security & Custom CAPTCHA

### Strict Portal Separation
- Users are uniquely keyed by `(email, user_category)` where `user_category` is:
  - `APPLICANT` → Student Portal (`/student`)
  - `INSTITUTE_STAFF` → Institute Portal (`/institute`)
  - `A2A_STAFF` → A2A Admin Portal (`/a2a`)
- Registering on one portal does **not** grant login access to any other portal.
- **A2A Portal is strictly invite-only:** `otp/send` and `otp/verify` verify an active `a2a_staff_members` record or `PENDING`/`ACCEPTED` `a2a_staff_invitations` row before sending/accepting OTPs.

### Passwords, OTP & OAuth
- **Hashing (`src/lib/password.ts`):** Node `crypto` salted `scrypt` password hashing.
- **Password Policy (`src/lib/password-policy.ts`):** Minimum 8 characters, at least 1 uppercase letter, 1 digit, and 1 special character; live checklist shown via `PasswordStrengthChecklist.tsx`.
- **OTP Verification (`src/lib/otp.ts`, `/api/auth/otp/send`, `/api/auth/otp/verify`):**
  - 6-digit email OTP stored hashed in `otp_tokens` with expiry, resend cooldown, max attempt cap, and temporary lockout.
  - Verifies account existence before sending login OTPs.
  - Supports `LOGIN`, `SIGNUP`, and `RESET_PASSWORD` purposes.
- **Forgot Password (`/api/auth/reset-password`):** Requires valid email input first, passes automatic human verification, verifies OTP, then unlocks new-password form.
- **Student Google OAuth (`/api/auth/google/start`, `/api/auth/google/callback`):** Enabled for students when Google OAuth env keys are configured.
- **Quick Demo Logins (`/api/auth/quick-login`):** Includes Student, **A2A-Approved Student** (`approved-student@demo.gcec.org`), and Vice-Chancellor presets.
- **Session Cookies (`src/lib/demo-session.ts`):** HMAC-SHA256 signed `gcec_session`, plus short-lived signed `totp_login` and `password_reset` cookies.

### TOTP Authenticator App (MFA)
- **Files:** `src/lib/totp.ts`, `src/lib/totp-user.ts`, `/api/auth/authenticator/{setup,verify,status,login-verify,disconnect}`.
- **Onboarding (`AuthenticatorOnboardingModal.tsx`):** New users can scan a QR code or skip for now. Temporary setup secrets are stored encrypted (AES-256-GCM) in `totp_setup_challenges` and deleted immediately upon verification or expiry.
- **Mandatory Login Verification (`AuthenticatorLoginStep.tsx`):** When `totpEnabled === true`, login requires passing the 6-digit TOTP code after email OTP verification.
- **Verified Disconnect:** Inside the header Profile menu, connected users can disconnect their authenticator **only after verifying a current 6-digit code** via `POST /api/auth/authenticator/disconnect`.

### Automatic Custom GCEC CAPTCHA (`src/lib/custom-captcha.ts`, `/api/auth/captcha`, `src/components/TurnstileWidget.tsx`)
- Replaced external Cloudflare Turnstile widget with a 100% custom, **automatic SHA-256 Proof-of-Work** check styled in GCEC's navy/amber/emerald design language (light & dark modes).
- `GET /api/auth/captcha?action=...` issues an HMAC-signed `pow_challenge` (`difficulty: 3`, ~30–100ms in WebCrypto `crypto.subtle.digest`).
- `POST /api/auth/captcha` verifies the solution and returns a single-use HMAC-signed `verifiedToken` (3-minute TTL, replay-protected via nonce map).
- Enforced server-side via `verifyTurnstileToken` in both `/api/auth/otp/send` (all non-resend `LOGIN`/`SIGNUP`/`RESET_PASSWORD`) and `/api/auth/otp/verify` (`LOGIN`/`SIGNUP`).
- Animated UI: dual-ring spinner + amber scanning shimmer (`"Checking you're human..."`), resolving after at least 650ms into a spring-popping emerald shield + drawn checkmark displaying **`Geez, You Not A Robot`** and a **`GCEC Shield`** badge.

### Auth UI Enhancements
- **`RevealableInput.tsx`:** Used for all password, confirm-password, OTP, and authenticator disconnect inputs. Features an eyebrow + eye toggle showing a real closed eyelid with downward eyelashes when hidden (no slash) and a raised eyebrow with cursor-tracking iris/pupil (via `atan2`) when open.
- **`AuthBackground.tsx`:** Layered organic wave SVG background with subtle ambient CSS drift animations.
- **Inline Validation & Delayed Checking (`src/lib/use-delayed-field-validation.ts`):** All auth, onboarding, invite-acceptance, add-course, and authenticator-disconnect forms use `noValidate`, red border highlighting, and inline red warning messages directly beneath invalid fields. Each field is automatically validated **2 seconds after receiving input** (debounced per field via `scheduleValidation`, cancelling stale errors immediately while typing) as well as synchronously on submit via `validateAll`. When a form cannot be submitted due to a validation or server issue, the error message is rendered **directly underneath the submission button**. All file and image upload errors (type, size, server, or network) are rendered inline directly beneath their respective upload fields.
- **Corporate Transactional Emails (`src/lib/email-templates.ts`, `src/lib/otp.ts`):** Brevo OTP emails (`LOGIN`, `SIGNUP`, `RESET_PASSWORD`) use table-based, inline-CSS corporate HTML templates with a gold accent bar, `#0B1F3A` GCEC header + portal badge, monospace `user-select: all` OTP panel, verification details table, security notice callout, corporate footer, hidden inbox preheader, and a structured plain-text fallback (`textContent`).

---

## 4. Canonical IDs, Locations & Country Phone Rules

### Canonical ID Generator (`src/lib/id-generator.ts`)
- Generates structured IDs for Institutes (`<TAG>-<CC><SS><CT>-<YY>`), Courses, Students (`<YY>-<COURSE>-<SEQ>`), Institute Members, and A2A Staff.

### Seeded Location Hierarchy & Pincode Toggle (`src/lib/locations.ts`, `src/components/LocationHierarchyPicker.tsx`, `/api/locations/pincode`)
- 12 seeded countries (`IN`, `US`, `GB`, `CA`, `AU`, `DE`, `SG`, `NP`, `AE`, `JP`, `FR`, `BD`) with cascading Country → State → City options and seeded + API pincode lookup.
- **Pincode field is placed first.**
- Includes **"Fill location automatically with Pincode"** checkbox (default checked):
  - When checked, entering or updating a pincode (≥ 4 chars) automatically updates Country, State, and City.
  - When unchecked, manual mode keeps Country, State, and City untouched regardless of pincode edits.

### Country-Based Phone Rules (`src/lib/locations.ts`)
- Every seeded country defines `{ dialCode, minDigits, maxDigits, groups, placeholder }`.
- Helpers: `getPhoneRuleForCountry`, `stripDialCode`, `formatPhoneDigitsForCountry`, `validatePhoneForCountry`.
- Auto-applies dial code, formats digits as typed, enforces max length, and validates exact length on client and server (`StudentOnboardingForm.tsx`, `/api/student/profile`, `InstituteWorkspace.tsx`, `InviteNotifications.tsx`).

---

## 5. Media & Document Storage Pipeline (Cloudinary)

### 4-Asset WebP Image Pipeline (`src/lib/cloudinary.ts`, `src/app/api/images/upload/route.ts`, `src/components/ImageEditorModal.tsx`)
- Framed `<ImageEditorModal />` supports `AVATAR_1_1` (`512×512` circular) and `BANNER_16_10` (`1280×800` landscape) with drag/zoom/rotate and `ResizeObserver`-backed responsive sizing.
- `uploadProcessedImageSet` stores **4 Cloudinary copies** per upload inside `gcec/<scope>/<uploaderId>/`:
  1. `<prefix>-original` (untouched original for future re-editing)
  2. `<prefix>-processed` (cropped/positioned editor output)
  3. `<prefix>-webp` (optimized delivery WebP — URL persisted in DB)
  4. `<prefix>-thumbnail` (compact WebP thumbnail)
- Slots: `student_photo`, `institute_banner`, `staff_photo`, `institute_section_image` (unique `section-<ts>-<rand>` prefix).

### End-to-End 4-Copy Image Deletion
- `src/lib/cloudinary.ts`: Exports `extractGcecCloudinaryImagePublicId`, `expandImageSetPublicIds`, `deleteProcessedImageSetByUrl`, and `deleteProcessedImageSetsByUrls` (`cloudinary.uploader.destroy(..., { resource_type: "image", invalidate: true })`, handling both 4-copy sets and legacy single uploads).
- `DELETE /api/images/upload`: Requires valid session and enforces portal folder scopes (`STUDENT` → `gcec/student/`, `INSTITUTE` → `gcec/institute/` & `gcec/staff/`, `A2A` → `gcec/`).
- `PATCH /api/institute/profile`: Diffs old vs. new `photoUrl` and `customSections` image URLs (`extractSectionImageUrls`) and deletes removed/replaced 4-copy sets only after DB save succeeds.
- `DELETE /api/a2a/institutes`: Cleans up banner and custom section images when an institute is deleted.
- Client wiring: `deleteUploadedImages` is called immediately on confirmed removal of unsaved/form photos (`StudentOnboardingForm`, `InstituteWorkspace`, `InviteNotifications`, `InstituteProfileSection`, and `InstitutePageVisualEditor` session uploads on removal or **Discard & Close**).

### Signed Document Viewing
- `GET /api/a2a/document` generates short-lived signed Cloudinary download URLs (`getSignedCloudinaryDownloadUrl`) to avoid 401 ACL failures on PDFs/transcripts.
- `PortalDocumentModal.tsx` renders uploaded documents directly inside the portal without exposing raw external URLs.

---

## 6. Portal Breakdown

### A. Student Portal (`/student`, `/student/institutes/[id]`)
- **Header:** `A2A Scholarship Portal - Student End`
- **Onboarding & Review Re-Application (`StudentOnboardingForm.tsx`, `/api/student/profile`):**
  - Pre-fills `fullName` from signup account name on fresh forms.
  - Photo upload (4-copy pipeline), country selection auto-applying dial code + phone length/formatting validation, passport/ID, DOB.
  - Secondary school info shown by default; optional Graduation section below.
  - Scoring criteria selector for overall score + unified Score &/or Grade configuration (with max score / highest grade) applied across all subjects; individual subject grades use a **scale-aware `<select>` dropdown** matched to the selected highest grade scale (clearing incompatible grades if the scale changes, while preserving legacy/draft values during hydration). **Strict max-score enforcement:** students cannot type an Overall Score higher than the selected criteria max (`PERCENTAGE` → `100`, `GPA_4` → `4`, `CGPA_10` → `10`) or any Subject Score higher than **Highest Score Possible** (inline red warning shown; lowering max score clamps existing subject scores).
  - **Courses of Interest (Required · 1 to 5):** Searchable selector from `/api/master-courses`, enforced on both client (`useDelayedFieldValidation`) and server (`min(1).max(5)` in `/api/student/profile`), saved inside `appliedPreferences.interestedCourses`.
  - When A2A marks a student as **Review Required**, the form re-opens **pre-filled with all previously entered data** (personal, photo, secondary, graduation, transcripts, interested courses) alongside the reviewer comment shown exclusively during re-application.
- **Approved Student Sidebar (collapsible submenus, `?tab=&sub=` + `sessionStorage` persistence):**
  - **Explore & Apply** → *Explore Institutes* (`StudentExploreInstitutes.tsx`, Grid/List views, location/course filters, clickable cards) | *Apply & Preferences* (hierarchical mapping: Institute → Course → Scholarship, Course → Institute → Scholarship, Scholarship → Course+Institute).
  - **Edit Profile** — Editable **Courses of Interest (1–5)**, Certifications (rendered inside Merit Credentials), and Extracurriculars. The entire Edit Profile section **freezes automatically** (client + server `403`) once the student has been referred to an institute.
  - **Application History** — Server-paginated preference submission history.
  - **Referrals Received** — Institute referrals and extended admission offers with accept and reject actions (both requiring clean UX; rejecting uses `ConfirmDeleteModal`, and accepting one offer automatically rejects all other pending offers with `autoRejectedCount` reported in the snackbar). Declined offers also appear as `"Offer Rejected"` in the 7-day notification feed.
- **Institute Detail Page (`/student/institutes/[id]`, `StudentInstituteDetailView.tsx`):**
  - Natural inline webpage rendering for custom sections (`InstituteSectionRenderer.tsx`), including formatted text (`A-`/`A+`, bold, italic, underline), customizable tables with single-column full-width rows, image grids, and the **Dynamic Annual Expense Calculator** (course + eligible scholarship selectors + live currency conversion via `/api/currency/rates` + flat scholarship excess clamping).
  - **Eligible Scholarships** displayed directly below general info with a **`Read more`** text button revealing **Sponsor**, **Amount**, and **Description**.
  - 3-level cascading accordions: **Course → Year → Sem/Tri → Subjects & Topics**.

### B. Institute Portal (`/institute`)
- **Header:** `A2A Scholarship Portal - Institute End`
- **Pre-Validation Entry (`InstituteWorkspace.tsx`):**
  - **Onboard Institute** (requires institute photo + onboarding staff photo, pincode-checkbox location picker, country-formatted registrar phone, accreditation docs).
  - **Join Existing Institute by Code** (`/api/institute/join-requests`) — max 1 active pending request per user, withdrawable with confirmation.
- **Validated Institute Sidebar (granular RBAC + collapsible submenus + refresh persistence):**
  - **Departments** — Add parent departments, add multiple sub-departments at once, **Configure** both parent and sub-departments, Delete (with confirmation).
  - **Courses** (`InstituteCoursesSection.tsx`) — Select from standardized `master_courses` (optional specialization checkbox), start year, duration, semester/trimester, **Fees (currency + amount per sem/tri)** directly inside **Add Course**, Pause/Resume, Configure, Delete, and Excel-style **`CourseMapperModal.tsx`** (`Save Data` button, `Import CSV` template prompt with `I have it` / `Import Template`, strict mismatch validation for years/semesters/trimesters/term-type/numeric fields, and discard confirmation on close).
  - **Members & Invites** (`InstituteMembersSection.tsx`) → *Members Directory* (search by name/email/phone/ID, filter by dept/role, edit access, remove) | *Send Invites* (role attached + unchecked-by-default custom extra access checkbox showing `(custom)` tag; **institute staff invite acceptance does NOT ask for Full Name** — account name is auto-attached) | *Join Requests* (select department & role before accepting, or reject).
  - **Referred Students** (`InstituteReferredStudentsSection.tsx`) — View full student profiles, extend admission offers.
  - **Roles & Access** (`InstituteRolesSection.tsx`, `PermissionMatrixEditor.tsx`) — Create/configure reusable roles & granular department/sub-department scopes (role updates reflect live on assigned users).
  - **Institute Page** (`InstituteProfileSection.tsx`, `InstitutePageVisualEditor.tsx`) — Cascading section manager + full-screen **Visual Page Editor** (interleaved/reorderable `PARAGRAPH` & `POINTS` sub-blocks with **`A-`/`A+` font size, Bold, Italic, Underline** formatting toolbar, `TABLE` up to 8×20 with **single-column full-width rows**, `IMAGES` grid up to 8 images with Per-Image/Per-Grid/Both captions, and **Dynamic Annual `EXPENSE_TABLE` (max 1)** with annual basis notice, `Last updated` timestamp, course & eligible scholarship selectors, **live FX currency converter (`/api/currency/rates`)**, automatic annual tuition from `feeAmount × 2/3`, pre- vs post-concession totals, and flat-scholarship excess clamping so tuition never goes negative, Student Preview mode, discard confirmation on close, orphaned upload cleanup). All numeric inputs across the app use plain text decimal/numeric fields (`inputMode="decimal"` / `"numeric"`) with no browser spinner controls.
  - **Activity Log** (`InstituteActivitySection.tsx`, `/api/institute/activities`) — `SUPER_ADMIN` and `VC_REGISTRAR` see **all** institute activities (department-scoped + `Institute-Wide` where `departmentId` is `null`), synced with the sidebar badge count in `/api/institute/onboarding`. Other roles remain strictly department-wise (`isNotNull(departmentId)`, scoped to permitted departments). Refresh button includes a spinning reload icon.
  - **End-to-End Department Scoping (`src/lib/institute-rbac.ts`)** — For any non-`SUPER_ADMIN` / non-`VC_REGISTRAR` role with `scopedDepartmentIds` assigned, **view and management** are strictly scoped to their assigned department(s) and child sub-departments across Departments (no top-level department creation), Courses, Course Subjects, Referred Students (filtered via `courses.instituteDepartmentId` with `OFFER_EXTENDED` logged under the course's department), Members, Invitations, Join Requests, Roles & Access, Activity Logs, and Workspace Bootstrap (`allDepartments` filtered). The **Institute Page** tab and edit endpoint are restricted to `SUPER_ADMIN`, `VC_REGISTRAR`, or unscoped `departments.manage`.

### C. A2A Admin Portal (`/a2a`, `/a2a/students`, `/a2a/institutes`, `/a2a/staff`)
- **Header:** `A2A Scholarship Portal - Admin End`
- **Invite-Only Granular RBAC** (`src/lib/a2a-rbac.ts`, `/api/a2a/workspace`).
- **Sidebar Badges:** **Manage Students** and **Manage Institutes** badges show **Pending Validation** counts.
- **Collapsible Submenus (chevron left of count badge, refresh persistence):**
  - **Manage Students** (`AdminStudentsClient.tsx`) → *Applications* (Inspect, **Mark as Review** with comment, Approve) | *Verified Students* (full profile, refined separate Secondary & Graduation sections, collapsed subjects, in-portal doc viewer, **Referrals filtered by student's up-to-5 interested courses & matching scholarships** with `"Show all institutes & courses"` toggle and **required per-institute course selector** stored on `student_referrals.course_id/course_code/course_title`, status tracking `Verified → Referred → Offered → Accepted`). Re-referring a student prompts A2A staff with a **Reason / Note for Re-Referral** input and **Cancel** / **Proceed** buttons when referring the same institute + course + scholarship mapping (or if previously `ACCEPTED`), via client modal + server `409 requiresConfirmation` guard. Selecting **Proceed** always sends the referral through (resetting status to `REFERRED`, clearing `offeredAt`/`acceptedAt`, updating `referredAt`, and logging the optional note in `a2a_activities`).
  - **Manage Institutes** (`AdminInstitutesClient.tsx`) → *Pending Validation* (Validate, **Mark as Review** with comment triggering pre-filled institute re-application, Configure, Delete) | *Validated Institutes* (Pause/Resume, Configure, Delete with Cloudinary cleanup) | *Course Catalog* (Manage standardized master courses).
  - **Document Sections Privacy:** Document lists/buttons in `AdminInstitutesClient.tsx`, `InstituteWorkspace.tsx`, and `PortalDocumentModal.tsx` hide raw uploaded filenames, showing clean labels (`View Document`, `Document 1`, `Uploaded Document`) while still passing the filename internally to `/api/a2a/document`.
  - **Publish Scholarships** (`A2AScholarshipsSection.tsx`) — Supports **Percentage (per sem/tri)** or **Flat Amount (+ currency)**, optional **Sponsor** and **Description**, eligible courses, dynamically filtered eligible institutes (only those offering the selected course), publish/unpublish/configure/delete. Student institute pages show a **`Read more`** toggle revealing sponsor, amount, and description.
  - **Manage A2A Staff** (`A2AStaffSection.tsx`) → *Staff & Invites* | *Roles & Access* | *Departments*.
  - **Activity Log** (`A2AActivitySection.tsx`, `/api/a2a/activities`) — **Super Admin** sees **all** A2A activities (department-scoped + `HQ / Portal` where `departmentId` is `null`); other staff roles remain strictly department-wise (`isNotNull(departmentId)`, scoped to permitted departments). Refresh button includes a spinning reload icon.

---

## 7. Shared UI, Navigation & Notification Architecture

- **Portal Header (`GcecLogo.tsx` + `PortalHeaderActions.tsx`):**
  - Dynamic portal end label: `A2A Scholarship Portal - Student End / Institute End / Admin End`.
  - **Profile Trigger:** Clean square `h-9 w-9` box showing the user's uploaded profile picture (fetched via `GET /api/auth/authenticator/status`, falling back to initials).
  - **Hover Profile Menu:** Shows identity, Authenticator status (Connect or verified 6-digit-code Disconnect), and Logout button.
- **7-Day Notification Center (`InviteNotifications.tsx`, `/api/invitations/my`):**
  - Hover-expanding dropdown (`pt-2` hover bridge) polling every 30s.
  - Maintains **last 7 days** of portal-specific notifications (offers, referrals, reviews, verifications, invites, join requests, pending students/institutes).
  - Per-user read/unread persistence in `localStorage` (`gcec_notif_read_v1:<portal>:<email>`, auto-pruned after 7 days), with **Mark as read / Mark unread** and **Mark all read**.
  - Clicking a notification marks it read and navigates directly to its modal, route, or tab (via `gcec:navigate-tab` event).
  - **Bell Alert Animation (`globals.css`):** On new unread notification, rings smoothly for **2 seconds** with **10% zoom** (`scale(1.1)`) and turns **golden** (`amber-400`/`amber-500`), respecting `prefers-reduced-motion`.
- **Responsive Viewport-Locked Layout & Animated Accordion Sidebar:**
  - Desktop portals use `lg:h-dvh lg:overflow-hidden` with `lg:h-full` left sidebar and independently scrollable right pane (`lg:overflow-y-auto`) so the sidebar never lifts off the bottom edge when scrolling.
  - Collapsible sidebar submenus across all 3 portals use smooth CSS Grid accordion transitions (`grid-rows-[0fr]` ↔ `grid-rows-[1fr]`, opacity + subtle vertical slide, `duration-300 ease-out`) and automatically **retract any other expanded menu** when opening a new one.
  - Responsive across mobile, tablet, and desktop (`overflow-x-clip`, `dvh`-safe modals, `touch-pan-x` tables).
- **Data Lists (`DataList.tsx`):**
  - Standardized search-highlighted, server-paginated tables with **bounded, in-place horizontally resizable columns** (drag header edge dividers; growing borrows space from columns to the right while shrinking gives space to the adjacent column; `80px` min width on regular columns, `96px` min width on the last `Actions` column; `minmax(<min>px, <w>fr)` tracks keep header and body aligned within the viewport; double-click divider to reset).
  - All 19 `Actions` columns across both Institute and A2A portals use portal-rendered **`DataListActionsMenu`** (`createPortal` to `document.body`, auto-flipping upward near viewport bottom, never clipped by horizontal scroll).
- **Confirmations & Feedback:**
  - Every remove/delete/withdraw action requires `ConfirmDeleteModal` (`ActionModal.tsx`).
  - Non-intrusive bottom-right `SnackbarHost.tsx` notifications (~5s) for all user actions.
- **OKLCH Dark Mode (`ThemeToggle.tsx`, `globals.css`, `GcecLogo.tsx`):**
  - Deepened layered OKLCH surface hierarchy (`--background`, `--card`, `--surface-soft`, `--muted`, `--primary`, `--accent-gold`), frosted blur headers, elevated modal/dropdown hairline rings & shadows, styled dark native file-upload buttons (`::file-selector-button`) and disabled inputs, full alpha/shade semantic tint coverage (`blue`/`emerald`/`amber`/`red`/`purple`/`indigo`), custom dark scrollbars, and selection highlights.

---

## 8. API Route Index (43 Routes)

- **Auth:** `/api/auth/otp/send`, `/api/auth/otp/verify`, `/api/auth/captcha`, `/api/auth/reset-password`, `/api/auth/quick-login`, `/api/auth/logout`, `/api/auth/public-config`, `/api/auth/google/start`, `/api/auth/google/callback`, `/api/auth/authenticator/setup`, `/api/auth/authenticator/verify`, `/api/auth/authenticator/status`, `/api/auth/authenticator/login-verify`, `/api/auth/authenticator/disconnect`
- **Shared / Media / Utility:** `/api/health`, `/api/currency/rates` (6h cached FX via `open.er-api.com` + fallback), `/api/images/upload` (`POST`/`DELETE`), `/api/invitations/my` (`GET`/`PATCH`), `/api/locations/pincode`, `/api/master-courses`, `/api/institutes/validated`
- **Shared Helpers (`src/lib/`):** `scholarship-utils.ts` (percentage/flat formatting, annual tuition, clamped concession math), `numeric-input.ts` (plain text decimal/integer sanitizers — zero `type="number"` inputs remain), `currency-rates.ts` (21 currencies + fallback FX rates + `convertCurrency`), `quick-login.ts` (fail-closed `ENVIRONMENT=test` gate for quick demo logins; `demo-*` session cookies are also rejected in `demo-session.ts` whenever quick login is disabled), `rate-limit.ts` (Postgres-backed atomic rate limiting via `auth_rate_limits`), `totp-challenge.ts` (single-use `totp_login_challenges` + `users.totp_last_used_step` replay protection).
- **Institute & A2A Super-Admin Exclusivity:** Only the first creator of an institute receives `SUPER_ADMIN`. Built-in `superadmin@gcec.gov.in` auto-provisioning is removed — bootstrap the first A2A Super-Admin with `scripts/create-first-a2a-superadmin.mjs`. `SUPER_ADMIN` cannot be granted or edited via roles, invites, join requests, or member access APIs; it can only be atomically transferred via `PATCH /api/institute/members` or `PATCH /api/a2a/staff` (`action: "TRANSFER_SUPER_ADMIN"`). Enforced in Postgres by `institute_members_single_super_admin_idx` and `a2a_staff_members_single_super_admin_idx`.
- **Security Hardening Summary:**
  - **Auth & Bot Protection:** Postgres-backed atomic rate limits across all auth endpoints (plus per-`(portal, purpose, email)` rate limiting on `POST /api/auth/otp/verify`, `POST /api/auth/captcha`, and `GET /api/locations/pincode`); `SendOtpSchema` bounds `name` (`<= 120`), `department` (`<= 80`), and `organizationLabel` (`<= 120`); `getClientIp()` trusts only `x-vercel-forwarded-for` on Vercel (or `TRUSTED_PROXY_HEADER` / rightmost `x-forwarded-for` hop otherwise); login password failure throttling pairs a hard `(IP, account)` limit with a soft per-account progressive delay; `otp/send` uses dummy async `scrypt` hashing, fixed non-privileged role defaults, unified `401` on `LOGIN`, generic `200` on `RESET_PASSWORD`, and non-enumerating `isResend=true`; `isResend` requires a non-expired unused OTP row and a browser-bound HMAC `gcec_otp_resend` cookie; `otp.ts` enforces universal cooldowns, persistent 30-min send caps, atomic SQL attempt reservation, and 8s Brevo timeouts; **Cloudflare Turnstile (VULN-21/VULN-22):** `turnstile.ts` fails closed against `siteverify` whenever `TURNSTILE_SECRET_KEY`/`TURNSTILE_SECRET` is set (token `<= 2048`, `success === true`, exact `action`, `TURNSTILE_HOSTNAMES` allowlist with `localhost`/`127.0.0.1` stripped in production — never falls back to local PoW); `TurnstileWidget.tsx` renders Turnstile with explicit `window.turnstile.reset(widgetId)` lifecycle resets and falls back to difficulty-4 PoW (`1_000_000` loop cap, Postgres `captcha_used_nonces`) only when no Turnstile secret is set; global CSP in `next.config.ts` allows `https://challenges.cloudflare.com` in `script-src`, `connect-src`, and `frame-src`.
  - **MFA & Sessions (SEC-08):** Real sessions are stored in Postgres (`sessions`) and revoked on logout, password reset, and staff removal; `src/lib/password.ts` uses async `crypto.scrypt`; TOTP login challenges are single-use (`jti`), max 5 atomic attempts, with 30s step replay protection; replacing an existing authenticator in `POST /api/auth/authenticator/verify` requires the current 6-digit TOTP code (replay-protected) or account password, sends a Brevo security alert email (`buildMfaChangeEmailContent` / `sendBrevoSecurityAlertEmail`), and revokes all other sessions via `revokeOtherUserSessions()`; disconnecting MFA also emails + revokes other sessions and is blocked (`403`) for `A2A` administrators; `resolveA2AContext()` fails closed until TOTP is enrolled, and `A2ASubpageShell`/`A2ASidebarShell` render `A2AMfaGate`.
  - **RBAC, Transactions & Integrity (SEC-07, SEC-10):** `a2a-rbac.ts` resolves Super Admin strictly from DB via read-only, React-`cache()`-memoized `resolveA2AContext(email)` (unused `sessionRole`/`sessionName` removed, `ensureA2ASeedData()` memoized once per process and invoked lazily in `/api/a2a/workspace`), and `recordA2AActivity`/`recordInstituteActivity` log audit failures instead of swallowing them; `GET /api/a2a/{roles,departments}` enforce `resolveA2AContext()`; `a2a/students` enforces `regionOrCountryScope`; `DELETE /api/a2a/institutes` (**SEC-07**) checks `student_referrals` & `student_submissions` and deletes courses + institute atomically in `db.transaction()`; `student/profile` (`POST` & `ACCEPT_OFFER`) and `institute/onboarding` (`POST`) use `db.transaction()` + `23505` → `409` backed by unique/partial-unique indexes (**SEC-10**); multi-step writes in `institute/join-requests`, `a2a/roles`, and `a2a/students` run inside `db.transaction()` with status guards; editing certifications/extracurriculars on a validated student resets `isValidated = false` and `validatedAt = null`; internal DB/env errors are sanitized.
  - **Uploads & Document Proxy (SEC-05, SEC-06):** Uploads validate binary magic bytes (`file-magic.ts`), Cloudinary URL allowlists, and rate limits; `POST`/`DELETE /api/images/upload` require institute page-edit permission (`SUPER_ADMIN`, `VC_REGISTRAR`, or unscoped `departments.manage`) for `institute_banner`/`institute_section_image` (pre-onboarding allows only `institute_banner`); `institute/profile` and `institute/onboarding` resubmissions (**SEC-05**) scope stale Cloudinary deletions to caller folder prefixes; student files & photos (**SEC-06**) upload with Cloudinary `type: "authenticated"` and randomized `student_photo-<hex>` names, served strictly via `/api/a2a/document` (supporting student self-access, referred-institute ownership check, and A2A per-section `students.view`/`institutes.view` + `regionOrCountryScope` + DB record URL check) with no raw unauthenticated fallback; existing 23 public `gcec/student/` assets are migrated to `authenticated` delivery.
  - **Database TLS, RLS & Dependencies (SEC-18, VULN-15, VULN-24..28):** `src/db/index.ts` and all `scripts/add-*.mjs` migration scripts (`scripts/db-ssl.mjs`) verify TLS (`rejectUnauthorized: true`) for every non-local Postgres URL; demo institute seeding is removed from `GET /api/a2a/institutes` into dev-only `scripts/seed-demo-institutes.mjs`; RLS is enabled and forced on all 37 `public` tables (`scripts/apply-rls-policies.sql`) with `0` `anon`/`authenticated`/`PUBLIC` grants and `withRlsContext` (`src/db/rls.ts`) wired via `AsyncLocalStorage` `db` proxy (`src/db/rls-storage.ts`, per-level `childMutex` serializing concurrent nested context switches — **VULN-26**) into all 6 auth libs, both RBAC libs (`a2a-rbac`, `institute-rbac`), and all DB-backed API routes (10 auth + 28 portal/shared routes); `gcec_institute_members_insert` checks `institutes.owner_email` (**VULN-24**), and `gcec_institute_invitations_update` restricts invitees to `status = 'PENDING'` with `trg_guard_institute_invitation_update` protecting privilege/scope columns (**VULN-25**); `otp/verify` passes trusted `clientIp` to Turnstile (**VULN-27**); `next.config.ts` sets `Permissions-Policy`, strict `default-src 'none'` CSP on `/api/a2a/document`, and `Cache-Control: private, no-store, max-age=0` on `/api/:path*` (**VULN-28**); `package.json` pins `overrides.esbuild: "^0.25.0"` (**VULN-15** — `npm audit` reports `0` vulnerabilities).
- **Maintenance Scripts (`scripts/`):** `db-ssl.mjs` (shared verified TLS helper), `apply-rls-policies.{sql,mjs}` (37-table forced RLS migration), `create-first-a2a-superadmin.mjs` (one-time A2A Super-Admin bootstrap), `seed-demo-institutes.mjs` (dev-only demo seed), `add-*.mjs` (verified-TLS schema scripts).
- **Student:** `/api/student/profile`, `/api/student/upload`, `/api/student/discover`, `/api/student/institutes`, `/api/student/institutes/[id]`
- **Institute:** `/api/institute/onboarding`, `/api/institute/profile`, `/api/institute/upload`, `/api/institute/departments`, `/api/institute/courses`, `/api/institute/course-subjects`, `/api/institute/members`, `/api/institute/invitations`, `/api/institute/join-requests`, `/api/institute/roles`, `/api/institute/referred-students`, `/api/institute/activities`
- **A2A Admin:** `/api/a2a/workspace`, `/api/a2a/students`, `/api/a2a/institutes`, `/api/a2a/scholarships`, `/api/a2a/staff`, `/api/a2a/roles`, `/api/a2a/departments`, `/api/a2a/activities`, `/api/a2a/document`

---

## 9. Environment Variables (Names Only — Never Commit Values)

- **Runtime Environment:** `ENVIRONMENT` (`"test"` enables quick demo logins; `"prod"` or unset disables `/api/auth/quick-login` with `403` and hides quick-login UI via `/api/auth/public-config`), `TRUSTED_PROXY_HEADER` (optional proxy header name outside Vercel)
- **Database:** `DATABASE_URL` (runtime `gcec_app` connection once enabled), `DATABASE_ADMIN_URL` (optional local/CI-only `postgres` connection for DDL migrations & RLS scripts — never set in Vercel runtime), `DATABASE_CA_CERT` (PEM, base64 PEM, or bare DER base64 for verified Postgres TLS)
- **Auth & Crypto (fail-closed — no hardcoded fallbacks):** `AUTH_SECRET`, `TOTP_ENCRYPTION_KEY`
- **Transactional Email (Brevo):** `BREVO_KEY` / `BREVO_API_KEY`, `EMAIL_FROM`
- **Google OAuth:** `GOOGLE_OAuth_KEY` / `GOOGLE_CLIENT_ID`, `GOOGLE_Oauth_SECRET` / `GOOGLE_CLIENT_SECRET`
- **Cloudinary:** `CLOUDINARY_URL` (or `CLOUDINARY_CLOUD_NAME`, `API_KEY`/`CLOUDINARY_API_KEY`, `API_SECRET`/`CLOUDINARY_API_SECRET`)
- **Cloudflare Turnstile (active, fail-closed when secret is set; difficulty-4 PoW fallback when unset):** `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` / `TURNSTILE_SECRET`, `TURNSTILE_HOSTNAMES` (`gcec-gamma.vercel.app` in prod, `gcec-git-preview-info-neo.vercel.app` in preview, `localhost,127.0.0.1` in local `.env`)

---

## 10. Development & Git Conventions

1. **Always verify before pushing:** `npm run lint && npm run build` must exit `0` with zero warnings and zero TypeScript errors.
2. **Never run `git add -A`:** Unrelated local files exist (`.gitignore`, `eslint.config.mjs`, `tsconfig.json`, `performance-testing/`, `security-audit/`). Always stage only the specific files changed for the task.
3. **Never call `setState` synchronously inside `useEffect`:** ESLint `react-hooks/set-state-in-effect` is active — use lazy `useState(() => ...)` initializers, `useMemo`, or async callbacks.
4. **Update `context.md`** after architectural, schema, API, or major feature changes so context stays accurate across sessions.
5. **Active branch:** Push updates to the `preview` branch only (do not push directly to `main`).
