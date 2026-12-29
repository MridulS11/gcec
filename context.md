# GCEC · A2A Scholarship Portal — Technical Context

> **Fresh technical reference** for the Global Cultural Exchange Council (GCEC) Admission to Alumni (A2A) Scholarship Portal. Last refreshed **2026-12-29**.
>
> - **Repository:** `/Users/m/.gemini/antigravity/scratch/gcec`
> - **Remotes:** `origin` (`https://github.com/MridulS11/gcec.git`), `marshmallow` (`git@github-marshmallow:MarshmallowMushroom11/gcec.git`)
> - **Branches (as of 2026-12-29):**
>   - `preview`: `9f809e8` (includes `interface` merge — `e900b0b`/`7078eec` hideable animated sidebar + WCAG 2.x fixes, `0536c59` live OTP timer / atomic cooldown / RBAC Active Sessions, and `3dd3050` 12 security controls)
>   - `interface` (UI work): `9f809e8` (fast-forward merged into `preview`)
>   - `main`: `2c25c33` (`style(ui): new hero with synced slideshow, sign-in backdrop, theme reveal`)
>   - `chore/add-impeccable-skill`: `3744dc8`

---

## 1. Deployments & Cloud Infrastructure

### Vercel Project
- **Project:** `gcec` (`prj_JioDJv7mxGBkTbHvBa6ZMaHqOsdn`)
- **Team:** `info-neo` (`team_HGOAWaGqPNWfeoI6e92kj1RF`)
- **Runtime Settings:** Next.js `16.5.1`, Node `26.x`, Fluid Compute enabled, default function region **`iad1` (US East)**, function timeout `300s`, build machine `basic` (fixed), standard memory
- **Protection & Firewall:**
  - `ssoProtection`: `enabled: true` (`all_except_custom_domains`)
  - `passwordProtection`: `enabled: false`
  - `trustedIps`: `enabled: false`
  - Vercel Firewall (`active`): `configured: false` (default firewall only; no custom WAF/rate-limit rules)

### Active Deployments

> Recorded before the commits listed above; not re-checked against Vercel since.

| Environment / Branch | Commit | Deployment ID | State | URL(s) |
| --- | --- | --- | --- | --- |
| **Production (`main`)** | `4b0fad5` | `dpl_2VLVUKPrBCRNUTa6MLi1HeJsBGyT` | `READY` (rollback candidate) | `https://gcec-gamma.vercel.app`, `https://gcec-info-neo.vercel.app`, `https://gcec-git-main-info-neo.vercel.app` |
| **Preview (`preview`)** | `03529d6` | `dpl_EBZVZjL919TqkZRWNGBYz8DZpMJ4` | `READY` | `https://gcec-git-preview-info-neo.vercel.app` |
| **Interface (`interface`)** | `ffcb64e` | `dpl_CxKHtA3BocvUAYtr22ATDR9VPTeM` | `READY` | `https://gcec-n99c10psy-info-neo.vercel.app` |

### Database Hosting & Operational Notes
- **Supabase PostgreSQL:** `aws-1-eu-west-1` (Ireland), Session Pooler (`:5432`, `pool_size: 15`, app uses `max: 1` per serverless worker; `max: 5` for `:6543` Transaction Pooler / local Postgres).
- **Runtime vs. Admin Roles:** Runtime app connects as **`gcec_app` (`rolsuper: false`, `rolbypassrls: false`)** under `ENABLE` + `FORCE ROW LEVEL SECURITY`. The `postgres` admin role (`BYPASSRLS`, DDL owner) is reserved strictly for local/CI migrations and RLS/bootstrap scripts (`DATABASE_ADMIN_URL`).
- **Cross-Region Latency:** Vercel functions run in `iad1` (US East) while Supabase is in `aws-1-eu-west-1` (Ireland), adding cross-Atlantic RTT to every DB query.
- **Preview Env Isolation Risk (`VULN-23`):** `ENVIRONMENT=test` (`quickLoginEnabled: true`) is set on `preview` (`gitBranch: "preview"`), while `DATABASE_URL`, `AUTH_SECRET`, `TOTP_ENCRYPTION_KEY`, `CLOUDINARY_URL`, `BREVO_KEY`, `EMAIL_FROM`, `TURNSTILE_*`, and `GOOGLE_O*` are currently shared across `["production", "preview"]`. Isolate Preview's DB and secrets (or set `ENVIRONMENT=prod` on Preview) before opening access beyond trusted maintainers.

---

## 2. Project Overview & Tech Stack

A multi-portal scholarship, admissions, institute onboarding, and referral management platform connecting **Students**, **Accredited Institutes**, and the **A2A Central Authority (Admin)**.

| Layer | Technology | Version / Notes |
| --- | --- | --- |
| Framework | Next.js (App Router, Turbopack; `cacheComponents` removed in `d82f2b0`) | `16.5.1` |
| UI Runtime | React / React DOM | `19.3.1` |
| Language | TypeScript | `^5` |
| Styling | Tailwind CSS v4 (`@tailwindcss/turbopack`) + Prospectus Light/Dark Theme | `4.3.3` |
| Database & ORM | PostgreSQL (Supabase) + Drizzle ORM / `pg` | `drizzle-orm ^0.45.4`, `pg ^8.23.1` |
| Validation | Zod | `^4.6.7` |
| Media Storage | Cloudinary SDK (`cloudinary ^2.11.0`) — 4-copy WebP pipeline + authenticated student docs | `gcec/<scope>/<uploaderId>/` |
| MFA / QR | Node `crypto` (AES-256-GCM + RFC 6238 TOTP) + `qrcode` | `^1.5.4` |
| Linting / Overrides | ESLint `^10` (`eslint-config-next 16.5.1`), `overrides.esbuild: "^0.25.0"` | `npm audit`: **`0` vulnerabilities** |

### NPM Scripts (`package.json`)
- `npm run dev` — Local development server
- `npm run build` — Production build + TypeScript typecheck
- `npm run lint` — ESLint
- `npm run db:generate` / `db:migrate` / `db:push` / `db:studio` — Drizzle Kit commands

---

## 3. Database & Forced RLS Architecture (`src/db/`, `scripts/`)

### Connection, TLS & Pooler Tuning (`src/db/index.ts`, `src/db/rls.ts`, `src/db/rls-storage.ts`)
- Enforces **verified TLS (`rejectUnauthorized: true`)** for every non-local Postgres URL via `normalizeCaCert(process.env.DATABASE_CA_CERT)` (supports PEM, escaped `\n`, base64 PEM, or bare DER base64). Migration scripts share `scripts/db-ssl.mjs`.
- `max: 1` for Supabase Session Pooler (`:5432`) with fast idle cleanup (`idleTimeoutMillis: 1000`); `max: 5` for Transaction Pooler (`:6543`) / local Postgres.
- Exports `withDbRetry()` for transient pooler/network errors.
- `src/db/index.ts` exports an `AsyncLocalStorage`-backed transparent `db` proxy (`src/db/rls-storage.ts`, deadlock-safe for `pool.max = 1`) so every `db.*` query inside `withRlsContext` / `withSessionRls` automatically runs on the active transaction carrying transaction-local `app.*` GUCs (`app.mode`, `app.portal`, `app.user_email`, `app.user_id`, `app.institute_id`).

### Row-Level Security (`scripts/apply-rls-policies.sql`)
- **`ENABLE` + `FORCE ROW LEVEL SECURITY`** on all **39 / 39** `public` tables with explicit `TO gcec_app` policies (`0` permissive `USING (true)` policies).
- **`anon`, `authenticated`, and `PUBLIC`:** `0` table/sequence grants (strict deny-all).
- Private `rls` schema holds `SECURITY INVOKER` GUC readers (`mode`, `portal`, `user_email`, `user_id`, `institute_id`) plus two cycle-breaking `SECURITY DEFINER` helpers locked with `SET search_path = ''` (`is_student_referred_to_current_institute`, `is_current_student_submission`).
- Wired into all auth helpers, both RBAC libs (`a2a-rbac`, `institute-rbac`), and all DB-backed API routes.
- **Hardening status:** `VULN-24` (`gcec_institute_members_insert` `is_creator` check) and `VULN-25` (`gcec_institute_invitations_update` `PENDING` guard + trigger protecting privilege columns) are applied live to Supabase via migration `harden_rls_vuln_24_25` and verified under `gcec_app`; `VULN-26` (per-level `childMutex` for nested `withRlsContext` calls in `src/db/rls.ts` / `src/db/rls-storage.ts`) is resolved.

### Full Schema — 39 PostgreSQL Tables (`src/db/schema.ts`)

| Domain | Tables |
| --- | --- |
| **Identity, Auth & Security (9)** | `users`, `sessions` (with `ip_address`, `user_agent`, `last_activity_at`), `otp_tokens`, `totp_setup_challenges`, `totp_login_challenges`, `auth_rate_limits`, `captcha_used_nonces`, `password_reset_challenges`, `idempotency_keys` |
| **Core Institutes & Curriculum (7)** | `institutes`, `institute_departments`, `department_memberships`, `master_courses`, `courses`, `course_subjects`, `institute_id_counters` |
| **Institute RBAC, Staff & Activity (5)** | `institute_roles`, `institute_invitations`, `institute_join_requests`, `institute_members`, `institute_activities` |
| **Students, Scholarships & Referrals (3)** | `student_submissions`, `scholarships`, `student_referrals` |
| **A2A Admin RBAC & Activity (5)** | `a2a_departments`, `a2a_roles`, `a2a_staff_members`, `a2a_staff_invitations`, `a2a_activities` |
| **Extended / Legacy Domain (10)** | `scholarship_schemes`, `applications`, `application_documents`, `application_status_history`, `acceptances`, `scholar_onboarding`, `alumni_profiles`, `grievances`, `cms_pages`, `audit_logs` |

- Latest schema migration applied live to Supabase: `add_security_controls_sessions_reset_idempotency` (`sessions.ip_address`, `sessions.user_agent`, `sessions.last_activity_at`, `password_reset_challenges`, and `idempotency_keys`, with `FORCE ROW LEVEL SECURITY` and `0` anon/auth grants).

### Key Uniqueness Indexes & Sequences
- `institutes_owner_email_unique_idx` — one institute per owner (`WHERE owner_email IS NOT NULL`)
- `student_sub_email_unique_idx` — one student profile per email
- `student_referrals_single_accepted_idx` — at most one `ACCEPTED` offer per student (`WHERE status = 'ACCEPTED'`)
- `institute_members_single_super_admin_idx` — single `SUPER_ADMIN` per institute
- `a2a_staff_members_single_super_admin_idx` — single A2A `SUPER_ADMIN`
- `student_applicant_id_seq` — atomic Applicant ID sequence (replaces non-atomic `count(*)+1`)

---

## 4. Authentication, Security Headers & Bot Protection

- **Strict Portal Separation:** Users uniquely keyed by `(email, user_category)`: `APPLICANT` (`/student`), `INSTITUTE_STAFF` (`/institute`), `A2A_STAFF` (`/a2a`). A2A Portal is strictly invite-only.
- **Passwords & OTP (`src/lib/password.ts`, `src/lib/password-policy.ts`, `src/lib/password-breach.ts`, `src/lib/password-reset-challenge.ts`, `src/lib/otp.ts`):**
  - Async salted `scrypt`, **12–128 chars** + uppercase + lowercase + digit + special character, common/breached password denylist (`password-policy.ts`), and HIBP k-anonymity check (`password-breach.ts`).
  - 6-digit email OTP stored hashed in `otp_tokens`, atomic SQL attempt reservation, universal cooldown with **atomic per-email cross-purpose cooldown guard** (`src/lib/otp.ts`, `0536c59`), live UI cooldown countdown timer (`login/page.tsx`, `a2a-admin/login/page.tsx`, `OtpVerificationStep.tsx`), persistent 30-min send cap, 8s Brevo timeout, and browser-bound HMAC `gcec_otp_resend` cookie.
  - Login failure throttling pairs hard `(IP, account)` lockout with soft per-account progressive delays (prevents lockout DoS) plus dummy async `scrypt` timing equalizer.
  - Supports `LOGIN`, `SIGNUP`, and `RESET_PASSWORD`. `/api/auth/reset-password` enforces single-use server-side `password_reset_challenges` (`password-reset-challenge.ts`) and revokes all active user sessions.
- **Request Guards & Replay Protection (`src/lib/request-guards.ts`):**
  - `Idempotency-Key` replay protection and per-user/per-IP burst/concurrency guards on write-heavy endpoints (`student/profile`, `institute/onboarding`, uploads, `a2a/students`).
- **Sessions & Quick Login (`src/lib/demo-session.ts`, `src/lib/session-store.ts`, `src/lib/quick-login.ts`):**
  - HMAC-SHA256 `gcec_session` backed by revocable Postgres `sessions` rows (`users.isActive` verified on every request).
  - Tracks `ip_address`, `user_agent`, and `last_activity_at`; enforces a **30-min inactivity timeout** and **max concurrent active sessions** (`A2A: 1`, `INSTITUTE`/`STUDENT`: `3`).
  - Sends Brevo security alert emails on logins from unrecognized IP/User-Agent pairs.
  - Self-service Active Sessions modal (`/api/auth/sessions`, `ActiveSessionsModal.tsx`) for individual users; RBAC-gated portal Active Sessions management (`sessions: { view, manage }`, `/api/a2a/sessions`, `/api/institute/sessions`, `PortalSessionsSection.tsx`) and A2A `REVOKE_SESSIONS` force-logout.
  - `AUTH_SECRET` and `TOTP_ENCRYPTION_KEY` fail closed with no hardcoded fallbacks.
  - `quick-login` gated by `ENVIRONMENT=test` (`403` otherwise); `demo-*` cookies rejected whenever quick login is disabled.
- **Step-Up Reauthentication (`src/lib/step-up-auth.ts`, `StepUpAuthModal.tsx`):**
  - Requires current password or TOTP verification for high-risk actions: Super-Admin transfers (`TRANSFER_SUPER_ADMIN`), institute deletion, staff/member removal, and role updates.
- **Sensitive Data Masking (`src/lib/data-masking.ts`):**
  - Masks phone numbers and passport numbers in directory/list views (`InstituteMembersSection.tsx`, `A2AStaffSection.tsx`).
  - *Note:* Data Access Audit (`#95`, logging sensitive PII reads / document downloads to `audit_logs`) is intentionally deferred for now.
- **TOTP MFA (`src/lib/totp*.ts`, `/api/auth/authenticator/*`):**
  - AES-256-GCM encrypted secrets at rest, single-use `totp_login_challenges` (5-attempt cap), 30s time-step replay protection.
  - Replacing an existing authenticator requires current TOTP code or password, revokes all other sessions, and sends a Brevo security alert email.
  - **Change (`03529d6`):** A2A authenticator enrollment is now **optional** instead of mandatory (reversing the earlier mandatory `A2AMfaGate` policy).
- **Student Google OAuth (`/api/auth/google/{start,callback}`):** CSRF `state` verified with `timingSafeEqual`; requires `email_verified === true`; supports TOTP challenge if enrolled.
- **Cloudflare Turnstile & PoW Fallback (`src/lib/turnstile.ts`, `src/lib/custom-captcha.ts`, `TurnstileWidget.tsx`):**
  - Fail-closed against Cloudflare `siteverify` whenever `TURNSTILE_SECRET_KEY`/`TURNSTILE_SECRET` is set (token `<= 2048`, exact `action`, `TURNSTILE_HOSTNAMES` allowlist with `localhost`/`127.0.0.1` stripped in prod — never falls back to local PoW).
  - Falls back to custom SHA-256 PoW (`difficulty: 4`, Postgres `captcha_used_nonces`) only when Turnstile secret is unset.
- **HTTP Security Headers (`next.config.ts`):**
  - Global: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security` (2y preload), `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, and global CSP (`https://challenges.cloudflare.com` allowed; `'unsafe-eval'` enabled **only** in dev).
  - `/api/:path*`: `Cache-Control: private, no-store, max-age=0`.
  - `/api/a2a/document`: `X-Frame-Options: SAMEORIGIN`, strict `default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; object-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`, `Cache-Control: private, no-store`.

---

## 5. UI Design System & Portal Pages

### Redesign Summary (`aacf4cb` → `7078eec` on `interface`)
- **University Prospectus Aesthetic:** Deep green ink palette, `Source Serif 4` headings over `Source Sans 3` body, square corners, ruled lists/sections in place of heavy cards, matching sidebars/tables/tabs/dialogs.
- **Responsive & Motion Polish:** Laptop viewport scaling (`147931c`), aligned single-row list toolbars, full-width mobile buttons/search, A2A light mode toggle support, slimmer portal sidebars with bulleted/spaced submenus (`ffcb64e`), and subtle CSS animations (turning logo globe, paper plane, spinning theme icon, login error shake, staggered sign-in side panel).

### Hideable Sidebar (`SidebarToggle.tsx`)
- All three portals can hide the sidebar: an edge tab on large screens, a slim bar below the menu on small ones. Animated, and remembered in `localStorage` (`gcec-sidebar`).

### Accessibility (WCAG 2.x, frontend only)
- **In place:** form field names, decorative icons hidden, table roles on `DataList`, page titles, skip link, `/sitemap`, darker grey text, text that follows the browser's size setting, a pause-animations button, keyboard column resizing, and dialog/menu focus handling (`A11yRuntime.tsx`).
- **Partly checked:** 1.3.2, 1.3.3, 1.4.1 (code search only); 1.4.3 and 1.4.4 (some screens only); 3.3.3 (server error messages unchanged).
- **Needs backend work or not applicable:** 2.2.1, 3.3.4, 1.2.1–1.2.5, 1.4.2, 4.1.1.
- **Not done:** screen reader testing. Do not claim compliance yet.

### App Router Pages (11 `page.tsx` files)
- Public & Auth: `/` (`src/app/page.tsx`), `/login`, `/a2a-admin/login`, `/sitemap`
- Student Portal: `/student`, `/student/institutes/[id]`
- Institute Portal: `/institute`
- A2A Admin Portal: `/a2a`, `/a2a/students`, `/a2a/institutes`, `/a2a/staff`

### Core Portal Capabilities (53 components in `src/components/`)
- **Student:** Onboarding & review re-application (`StudentOnboardingForm.tsx`), Courses of Interest (1–5), strict score-scale enforcement, Explore Institutes & Apply/Preferences, Edit Profile (freezes upon referral), Application History, Referrals Received (accepting one auto-rejects other pending offers), Institute Detail View with dynamic Annual Expense Calculator (`/api/currency/rates`).
- **Institute:** Onboard Institute or Join Existing by Code (`/api/institute/join-requests`), parent/sub-departments, courses & CSV `CourseMapperModal`, members/invites/join-requests, referred students, roles & permission matrix, visual Institute Page Editor (blocks, tables, image grids, dynamic expense table), activity logs, and end-to-end `scopedDepartmentIds` isolation.
- **A2A Admin:** Invite-only granular RBAC, single exclusive Super-Admin with atomic transfer (`TRANSFER_SUPER_ADMIN`, bootstrap via `scripts/create-first-a2a-superadmin.mjs`), Applications & Verified Students (Review/Approve/Refer with duplicate-mapping confirmation), Pending/Validated Institutes & Master Course Catalog, Scholarships (Percentage or Flat Amount), Staff/Roles/Departments, Activity Logs.
- **Active Sessions (`PortalSessionsSection.tsx`):** A2A and institute portals list and revoke staff sessions, gated by the `sessions` permission.
- **Media Pipeline (Cloudinary):** 4-copy WebP upload (`original`, `processed`, `webp`, `thumbnail`), magic-byte validation (`file-magic.ts`), scoped deletions (`gcec/<scope>/<id>/`), authenticated delivery for student assets, and signed proxy viewing via `GET /api/a2a/document` + `PortalDocumentModal.tsx`.
- **Locations & Phones (`src/lib/locations.ts`):** 12 seeded countries, pincode-first lookup (`/api/locations/pincode`, auto-fill toggle), and country-specific phone dial codes/lengths/formatting.

---

## 6. API Route Index (50 Routes)

- **Auth (15):** `/api/auth/sessions`, `/api/auth/otp/send`, `/api/auth/otp/verify`, `/api/auth/captcha`, `/api/auth/reset-password`, `/api/auth/quick-login`, `/api/auth/logout`, `/api/auth/public-config`, `/api/auth/google/start`, `/api/auth/google/callback`, `/api/auth/authenticator/setup`, `/api/auth/authenticator/verify`, `/api/auth/authenticator/status`, `/api/auth/authenticator/login-verify`, `/api/auth/authenticator/disconnect`
- **Shared / Public / Utility (7):** `/api/health`, `/api/currency/rates`, `/api/images/upload` (`POST`/`DELETE`), `/api/invitations/my` (`GET`/`PATCH`), `/api/locations/pincode`, `/api/master-courses`, `/api/institutes/validated`
- **Student (5):** `/api/student/profile`, `/api/student/upload`, `/api/student/discover`, `/api/student/institutes`, `/api/student/institutes/[id]`
- **Sessions:** `/api/a2a/sessions`, `/api/institute/sessions`
- **Institute (12):** `/api/institute/onboarding`, `/api/institute/profile`, `/api/institute/upload`, `/api/institute/departments`, `/api/institute/courses`, `/api/institute/course-subjects`, `/api/institute/members`, `/api/institute/invitations`, `/api/institute/join-requests`, `/api/institute/roles`, `/api/institute/referred-students`, `/api/institute/activities`
- **A2A Admin (9):** `/api/a2a/workspace`, `/api/a2a/students`, `/api/a2a/institutes`, `/api/a2a/scholarships`, `/api/a2a/staff`, `/api/a2a/roles`, `/api/a2a/departments`, `/api/a2a/activities`, `/api/a2a/document`

---

## 7. Shared Libraries (`src/lib/` — 38 Files) & Scripts (`scripts/` — 11 Files)

- **Auth & Security:** `auth-helpers.ts`, `custom-captcha.ts`, `demo-session.ts`, `otp.ts`, `password.ts`, `password-breach.ts`, `password-policy.ts`, `password-reset-challenge.ts`, `quick-login.ts`, `rate-limit.ts`, `request-guards.ts`, `session-store.ts`, `step-up-auth.ts`, `totp.ts`, `totp-challenge.ts`, `totp-user.ts`, `turnstile.ts`
- **RBAC & Domain:** `a2a-rbac.ts`, `institute-rbac.ts`, `rbac-utils.ts`, `id-generator.ts`, `institute-sections.ts`, `master-courses.ts`, `scholarship-utils.ts`, `student-display.ts`
- **Data, Storage & Formatting:** `cloudinary.ts`, `currency-rates.ts`, `data-masking.ts`, `email-templates.ts`, `file-magic.ts`, `locations.ts`, `numeric-input.ts`, `pagination.ts`, `validation.ts`, `activity-format.ts`, `snackbar.ts`
- **React Hooks:** `use-debounced-value.ts`, `use-delayed-field-validation.ts`
- **Scripts (`scripts/`):** `db-ssl.mjs`, `apply-rls-policies.sql`, `apply-rls-policies.mjs`, `create-first-a2a-superadmin.mjs`, `seed-demo-institutes.mjs`, `add-authenticator-tables.mjs`, `add-institute-profile-and-fees.mjs`, `add-join-requests-table.mjs`, `add-photo-columns.mjs`, `add-search-indexes.mjs`, `add-student-review-columns.mjs`

---

## 8. Environment Variables (Names Only — Never Commit Values)

- **Runtime:** `ENVIRONMENT` (`"test"` enables quick demo logins; `"prod"` or unset disables), `TRUSTED_PROXY_HEADER`
- **Database:** `DATABASE_URL` (runtime `gcec_app`), `DATABASE_ADMIN_URL` (local/CI DDL only), `DATABASE_CA_CERT`
- **Auth & Crypto:** `AUTH_SECRET`, `TOTP_ENCRYPTION_KEY`
- **Email (Brevo):** `BREVO_KEY` / `BREVO_API_KEY`, `EMAIL_FROM`
- **Google OAuth:** `GOOGLE_OAuth_KEY` / `GOOGLE_CLIENT_ID`, `GOOGLE_Oauth_SECRET` / `GOOGLE_CLIENT_SECRET`
- **Cloudinary:** `CLOUDINARY_URL` (or `CLOUDINARY_CLOUD_NAME`, `API_KEY`/`CLOUDINARY_API_KEY`, `API_SECRET`/`CLOUDINARY_API_SECRET`)
- **Cloudflare Turnstile:** `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` / `TURNSTILE_SECRET`, `TURNSTILE_HOSTNAMES`

---

## 9. Testing, Audits & Git Conventions

- **Performance Suite (`performance-testing/`):** Grafana k6 framework (9 scenarios, smoke/load/stress/spike configs, `API_INVENTORY.md`, `FINDINGS_REPORT.md`, synthetic cleanup script). Note: live Supabase currently had `0` `gin_trgm_ops` trigram indexes in the last catalog check — re-run `scripts/add-search-indexes.mjs` after migrations to restore indexed `ILIKE` search.
- **Security Suite (`security-audit/`):** Reports (`executive-summary.md`, `vulnerability-report.md`, domain reports), `remediation/pre-production-checklist.md`, and 48 automated tests (`node --test security-audit/test-cases/*/*.test.ts`).
- **Verification before push:** `npm run lint && npm run build` must exit `0`.
- **Do not run `git add -A`:** Local untracked/modified audit & config files exist (`.gitignore`, `AGENTS.md`, `eslint.config.mjs`, `tsconfig.json`, `performance-testing/`, `security-audit/`). Stage only task-specific files.
- **ESLint rule:** Avoid synchronous `setState` inside `useEffect` (`react-hooks/set-state-in-effect`).
- **Branch workflow:** Current UI work is on `interface`; `preview` tracks staging/pre-prod; `main` deploys Production (`gcec-gamma.vercel.app`).
