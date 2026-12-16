# GCEC — A2A (Admission to Alumni) Scholarship Portal

Next.js + Node.js + PostgreSQL portal for the Global Cultural Exchange Council (GCEC).

## Tech Stack
- **Frontend & API:** Next.js (App Router, TypeScript, Tailwind CSS) + Node.js
- **Database:** PostgreSQL + Drizzle ORM
- **Object Storage:** AWS S3 / Cloudflare R2
- **Hosting & CI/CD:** GitHub + Vercel
- **Messaging & Support:** Brevo / Sender + Zoho + Client SMS Gateway

## Canonical ID Formats
- **Institute ID:** `<INST>-<CC><SS><CITY>-<YY>` (e.g., `PC-USCASA-26`)
- **Course ID:** `<INST>-<COURSE>-<YY>` (e.g., `PC-BEAI-26`)
- **Applicant ID:** `<YY>-<CourseCode>-<Seq6>` (e.g., `26-BEAI-000001`, global A2A sequence)
- **Acceptance ID:** `<YY>-<CourseCode>-<Ins>-<Seq6>` (e.g., `26-BEAI-PC-000001`, institute-wide sequence)

## Getting Started
1. Copy environment variables:
   ```bash
   cp .env.example .env.local
   ```
2. Push the Drizzle schema to PostgreSQL:
   ```bash
   npm run db:push
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
