# GCEC — A2A (Admission to Alumni) Scholarship Portal

A multi-portal scholarship, admissions, institute onboarding, and referral management platform for the **Global Cultural Exchange Council (GCEC)**. It connects **Students**, **Accredited Institutes**, and the **A2A Central Authority (Admin)** in a single Next.js + PostgreSQL application.

---

## Portals & Core Features

### Student Portal (`/student`)
- **Application Onboarding:** Seeded country, state, city, and pincode lookup; country-aware phone formatting and validation; profile photo upload with an in-app image editor (4-copy WebP pipeline); and required selection of **1–5 Courses of Interest**.
- **Hierarchical Explore & Apply:** Discover accredited institutes, courses, and scholarships in any order (Institute → Course → Scholarship, or starting from Course / Scholarship) and save complete preference mappings.
- **Edit Profile:** Manage certifications (displayed in Merit Credentials), extracurriculars, and courses of interest. Automatically freezes (client + server `403`) once referred to an institute.
- **Application History:** Server-paginated history of submitted preference mappings.
- **Referrals Received & Offers:** View institute referrals and admission offers, **accept** or **reject** offers (with confirmation dialogs), and automatically decline other pending offers upon accepting one.

### Institute Management Portal (`/institute`)
- **Institute Onboarding & Review:** Multi-step onboarding with document/photo uploads, pre-filled re-application when marked for review by A2A, and join-by-institute-code requests for staff.
- **Departments & Sub-Departments:** Hierarchical department structure configurable with nested sub-departments.
- **Courses & Course Mapper:** Add/edit/pause/delete courses with fees and duration, plus an Excel-style **Course Mapper** for bulk curriculum entry with downloadable CSV template, import flow, and year/term mismatch detection.
- **Referred Students:** Inspect full referred student profiles, merit credentials, and documents, and extend admission offers.
- **Visual Institute Page Editor:** Build custom landing pages using reorderable paragraphs, bullet points, tables, and image grids (up to 8 images with captions) plus a Student Preview mode.
- **Granular RBAC & Department Scoping:** Reusable roles and custom permissions. Roles assigned to specific departments are strictly scoped for **view and management** across departments, courses, course subjects, referred students, members, invitations, join requests, roles, and activity logs. **Super Admin** and **VC / Registrar** retain full institute-wide access (including all logs).

### A2A Admin Portal (`/a2a`)
- **Invite-Only Staff Workspace:** Granular RBAC across A2A departments, roles, invitations, and staff members.
- **Manage Students:** Inspect pending and verified applications, **Mark as Review** with comments, approve students, and refer verified students to matching institutes/courses/scholarships (with a duplicate-mapping confirmation prompt, optional re-referral note, and **Cancel** / **Proceed** flow).
- **Manage Institutes & Course Catalog:** Validate or mark institutes for review, pause/resume/delete institutes (with media cleanup), and manage standardized master courses.
- **Publish Scholarships:** Configure percentage waivers, eligible courses, and eligible institutes.
- **Activity Logs:** **Super Admin** sees all A2A logs (including `HQ / Portal`-wide entries); department-scoped staff see strictly their assigned department logs.

### Security & Authentication
- **Strict Portal Separation:** Accounts are uniquely keyed by `(email, user_category)` (`APPLICANT`, `INSTITUTE_STAFF`, `A2A_STAFF`).
- **Password & Email OTP Auth:** Salted `scrypt` password hashing, enforced password policy with live checklist, and corporate-styled 6-digit email OTP verification via Brevo (signup, login, and password reset).
- **TOTP Authenticator App (MFA):** Optional QR-code onboarding with AES-256-GCM encrypted temporary setup secrets, mandatory 6-digit login verification when enabled, and verified disconnect.
- **Google OAuth & Custom CAPTCHA:** Student Sign in with Google (when configured) and an automatic, custom SHA-256 Proof-of-Work verification widget.
- **UI & UX:** Responsive layout, resizable directory columns, smooth accordion sidebars, bottom-right snackbar notifications, 7-day notification history, and OKLCH light/dark modes.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework & API** | Next.js 16.5 (App Router, Turbopack, TypeScript 5) |
| **UI & Styling** | React 19, Tailwind CSS v4 (OKLCH Light/Dark Mode) |
| **Database & ORM** | PostgreSQL (Supabase compatible) + Drizzle ORM + `pg` |
| **Validation** | Zod v4 |
| **Media & Documents** | Cloudinary SDK (4-copy WebP image pipeline + signed document proxy) |
| **Email** | Brevo Transactional Email API |
| **MFA / Crypto** | Node `crypto` (`scrypt`, HMAC-SHA256, AES-256-GCM, TOTP) + `qrcode` |
| **Linting** | ESLint 10 + `eslint-config-next` |

---

## Canonical ID Formats

- **Institute ID:** `<INST>-<CC><SS><CITY>-<YY>` (e.g., `PC-USCASA-26`)
- **Course ID:** `<INST>-<COURSE>-<YY>` (e.g., `PC-BEAI-26`)
- **Applicant ID:** `<YY>-<CourseCode>-<Seq6>` (e.g., `26-BEAI-000001`, global A2A sequence)
- **Acceptance ID:** `<YY>-<CourseCode>-<Ins>-<Seq6>` (e.g., `26-BEAI-PC-000001`, institute-wide sequence)

---

## Prerequisites

- **Node.js** `20+` and **npm**
- **PostgreSQL** database (e.g., Supabase Session Pooler or local Postgres)
- **Cloudinary** account (for profile photos, institute images, and uploaded documents)
- *(Optional)* **Brevo** API key for sending real OTP emails
- *(Optional)* **Google OAuth** credentials for Student Google Sign-In

---

## Environment Variables

Create a `.env` file in the project root with the variables below:

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `AUTH_SECRET` | Yes | Secret used to sign session, CAPTCHA, and short-lived auth cookies |
| `TOTP_ENCRYPTION_KEY` | Yes | 32-byte key (hex or base64) used to encrypt TOTP secrets with AES-256-GCM |
| `CLOUDINARY_CLOUD_NAME` | Yes* | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Yes* | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Yes* | Cloudinary API secret |
| `CLOUDINARY_URL` | Optional* | Alternative single-URL Cloudinary configuration |
| `BREVO_API_KEY` | Optional | Brevo API key for sending transactional OTP emails |
| `EMAIL_FROM` | Optional | Sender email address for OTP emails |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth client ID (Student portal) |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth client secret (Student portal) |

*\*Provide either `CLOUDINARY_URL` or the three separate `CLOUDINARY_*` variables.*

---

## Running Locally

1. **Clone the repository and install dependencies:**
   ```bash
   git clone https://github.com/MridulS11/gcec.git
   cd gcec
   npm install
   ```

2. **Configure environment variables:**
   Create `.env` in the repository root and fill in the required values listed above.

3. **Push the Drizzle schema to PostgreSQL:**
   ```bash
   npm run db:push
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```

5. **Open the app:**
   Visit `http://localhost:3000`.
   - **Student & Institute Login:** `/login` (includes quick demo logins for Student, A2A-Approved Student, and Vice-Chancellor)
   - **Student Portal:** `/student`
   - **Institute Portal:** `/institute`
   - **A2A Admin Login:** `/a2a-admin/login`
   - **A2A Admin Portal:** `/a2a`

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create an optimized production build and run TypeScript checks |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run db:generate` | Generate Drizzle SQL migration files |
| `npm run db:migrate` | Apply Drizzle SQL migrations |
| `npm run db:push` | Push schema changes directly to PostgreSQL |
| `npm run db:studio` | Open Drizzle Studio database inspector |

---

## Documentation

For detailed architecture, database schema (34 tables), API route maps, and implementation notes, see [context.md](./context.md).
