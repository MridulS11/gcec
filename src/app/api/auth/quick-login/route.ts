import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  type SessionPayload,
} from "@/lib/demo-session";

const QuickLoginSchema = z.object({
  preset: z.enum(["STUDENT", "VICE_CHANCELLOR", "SUPER_ADMIN"]),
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
  VICE_CHANCELLOR: {
    session: {
      userId: "demo-vc-1",
      name: "Dr. Elena Vance (Vice-Chancellor)",
      email: "vc@pc-uscasa-26.edu",
      portal: "INSTITUTE",
      role: "VC",
      organizationLabel: "Princeton College (PC-USCASA-26)",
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

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = QuickLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid quick-login preset" }, { status: 400 });
  }

  const preset = PRESETS[parsed.data.preset];
  const token = signSessionToken(preset.session);

  const res = NextResponse.json({
    ok: true,
    redirectTo: preset.redirectTo,
    user: preset.session,
  });

  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return res;
}
