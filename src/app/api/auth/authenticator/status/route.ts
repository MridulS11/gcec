import { NextResponse } from "next/server";
import { eq, lt } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import {
  a2aStaffMembers,
  instituteMembers,
  institutes,
  studentSubmissions,
  totpSetupChallenges,
} from "@/db/schema";
import { toProxiedStudentAssetUrl } from "@/lib/cloudinary";
import { getServerSession } from "@/lib/demo-session";
import { resolveSessionDbUser } from "@/lib/totp-user";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Purge any expired temporary authenticator setup secrets
  await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx
      .delete(totpSetupChallenges)
      .where(lt(totpSetupChallenges.expiresAt, new Date())),
  );

  const dbUser = await resolveSessionDbUser(session);
  const connected = Boolean(
    dbUser?.totpEnabled && dbUser?.totpSecretEncrypted,
  );

  // Resolve uploaded profile picture for the logged-in user
  let photoUrl: string | null = null;
  const email = session.email.trim().toLowerCase();
  try {
    photoUrl = await withRlsContext(
      { mode: "user", portal: session.portal, userEmail: email },
      async (tx) => {
        if (session.portal === "STUDENT") {
          const [student] = await tx
            .select({
              photoUrl: studentSubmissions.photoUrl,
              personalInfo: studentSubmissions.personalInfo,
            })
            .from(studentSubmissions)
            .where(eq(studentSubmissions.email, email))
            .limit(1);
          const pInfo = student?.personalInfo as Record<string, unknown> | null;
          const fromPersonal =
            typeof pInfo?.photoUrl === "string" ? pInfo.photoUrl.trim() : "";
          return toProxiedStudentAssetUrl(
            student?.photoUrl?.trim() || fromPersonal || null,
          );
        }
        if (session.portal === "INSTITUTE") {
          const [member] = await tx
            .select({ photoUrl: instituteMembers.photoUrl })
            .from(instituteMembers)
            .where(eq(instituteMembers.email, email))
            .limit(1);
          if (member?.photoUrl?.trim()) {
            return member.photoUrl.trim();
          }
          const [owned] = await tx
            .select({ photoUrl: institutes.photoUrl })
            .from(institutes)
            .where(eq(institutes.ownerEmail, email))
            .limit(1);
          return owned?.photoUrl?.trim() || null;
        }
        if (session.portal === "A2A") {
          const [staff] = await tx
            .select({ photoUrl: a2aStaffMembers.photoUrl })
            .from(a2aStaffMembers)
            .where(eq(a2aStaffMembers.email, email))
            .limit(1);
          return staff?.photoUrl?.trim() || null;
        }
        return null;
      },
    );
  } catch {
    // non-fatal; fall back to initials
  }

  return NextResponse.json(
    {
      connected,
      enrolledAt: connected ? (dbUser?.totpEnrolledAt ?? null) : null,
      photoUrl,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
