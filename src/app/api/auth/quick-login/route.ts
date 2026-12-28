import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { withDbRetry } from "@/db";
import { withRlsContext } from "@/db/rls";
import { studentSubmissions } from "@/db/schema";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  type SessionPayload,
} from "@/lib/demo-session";
import { isQuickLoginEnabled } from "@/lib/quick-login";

const APPROVED_STUDENT_EMAIL = "approved-student@demo.gcec.org";
const APPROVED_STUDENT_APPLICANT_ID = "26-DEMO-000001";

const QuickLoginSchema = z.object({
  preset: z.enum(["STUDENT", "APPROVED_STUDENT", "VICE_CHANCELLOR", "SUPER_ADMIN"]),
  email: z.string().email().optional(),
});

const PRESETS: Record<
  z.infer<typeof QuickLoginSchema>["preset"],
  { session: Omit<SessionPayload, "exp">; redirectTo: string }
> = {
  STUDENT: {
    session: {
      userId: "demo-student-1",
      name: "Aarav Mehta (Demo Student)",
      email: "student@demo.gcec.org",
      portal: "STUDENT",
      role: "APPLICANT",
      organizationLabel: "Applicant ID: 26-BEAI-000001",
    },
    redirectTo: "/student",
  },
  APPROVED_STUDENT: {
    session: {
      userId: "demo-approved-student-1",
      name: "Approved Demo Student",
      email: APPROVED_STUDENT_EMAIL,
      portal: "STUDENT",
      role: "APPLICANT",
      organizationLabel: `Applicant ID: ${APPROVED_STUDENT_APPLICANT_ID}`,
    },
    redirectTo: "/student",
  },
  VICE_CHANCELLOR: {
    session: {
      userId: "demo-vc-1",
      name: "Demo Vice-Chancellor",
      email: "demo-vc@institute.edu",
      portal: "INSTITUTE",
      role: "VC",
      organizationLabel: "Institute Management",
    },
    redirectTo: "/institute",
  },
  SUPER_ADMIN: {
    session: {
      userId: "demo-superadmin-1",
      name: "A2A Super Admin",
      email: "superadmin@gcec.gov.in",
      portal: "A2A",
      role: "SUPER_ADMIN",
      organizationLabel: "GCEC Headquarters (All Departments)",
    },
    redirectTo: "/a2a",
  },
};

async function ensureApprovedDemoStudent() {
  await withRlsContext(
    { mode: "user", portal: "STUDENT", userEmail: APPROVED_STUDENT_EMAIL },
    async (tx) => {
      const [existing] = await tx
        .select({
          id: studentSubmissions.id,
          isValidated: studentSubmissions.isValidated,
        })
        .from(studentSubmissions)
        .where(eq(studentSubmissions.email, APPROVED_STUDENT_EMAIL))
        .limit(1);

      if (!existing) {
        await tx
          .insert(studentSubmissions)
          .values({
            applicantId: APPROVED_STUDENT_APPLICANT_ID,
            fullName: "Approved Demo Student",
            email: APPROVED_STUDENT_EMAIL,
            isValidated: true,
            validatedAt: new Date(),
            coursePreference: "Pending student selection",
            personalInfo: {
              nationality: "Global",
              passportNo: "DEMO-APPROVED-01",
              dateOfBirth: "2004-05-15",
              phone: "+1 555-010-2026",
            },
            meritCredentials: {
              secondaryOverallScore: "94%",
            },
            educationalInfo: {
              secondarySchool: "GCEC Global Preparatory Academy",
              secondaryPassingYear: "2022",
              secondaryOverallScore: "94%",
              secondarySubjects:
                "Mathematics (96%), Physics (93%), Computer Science (95%)",
            },
            subjectPreferences: [],
            institutePreferences: [],
            appliedPreferences: {
              institutes: [],
              courses: [],
              scholarships: [],
              appliedAt: null,
            },
          })
          .onConflictDoNothing();
      } else if (!existing.isValidated) {
        await tx
          .update(studentSubmissions)
          .set({ isValidated: true, validatedAt: new Date() })
          .where(eq(studentSubmissions.id, existing.id));
      }
    },
  );
}

export async function POST(req: NextRequest) {
  if (!isQuickLoginEnabled()) {
    return NextResponse.json(
      { error: "Quick login is disabled in this environment." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = QuickLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid quick-login preset" }, { status: 400 });
  }

  if (parsed.data.preset === "APPROVED_STUDENT") {
    try {
      await withDbRetry(() => ensureApprovedDemoStudent());
    } catch (err) {
      console.error("Approved demo student provisioning failed:", err);
      return NextResponse.json(
        { error: "Database is temporarily busy. Please try again." },
        { status: 503 },
      );
    }
  }

  const preset = PRESETS[parsed.data.preset];
  const sessionData: Omit<SessionPayload, "exp"> = {
    ...preset.session,
    email:
      parsed.data.preset === "SUPER_ADMIN" ||
      parsed.data.preset === "APPROVED_STUDENT"
        ? preset.session.email
        : parsed.data.email?.trim().toLowerCase() || preset.session.email,
  };
  const token = signSessionToken(sessionData);

  const res = NextResponse.json(
    {
      ok: true,
      redirectTo: preset.redirectTo,
      user: sessionData,
    },
    { headers: { "Cache-Control": "no-store" } },
  );

  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return res;
}
