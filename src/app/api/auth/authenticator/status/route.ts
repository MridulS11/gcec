import { NextResponse } from "next/server";
import { eq, lt } from "drizzle-orm";
import { db } from "@/db";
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
  await db
    .delete(totpSetupChallenges)
    .where(lt(totpSetupChallenges.expiresAt, new Date()));

  const dbUser = await resolveSessionDbUser(session);
  const connected = Boolean(
    dbUser?.totpEnabled && dbUser?.totpSecretEncrypted,
  );

  // Resolve uploaded profile picture for the logged-in user
  let photoUrl: string | null = null;
  const email = session.email.trim().toLowerCase();
  try {
    if (session.portal === "STUDENT") {
      const [student] = await db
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
      photoUrl = toProxiedStudentAssetUrl(
        student?.photoUrl?.trim() || fromPersonal || null,
      );
    } else if (session.portal === "INSTITUTE") {
      const [member] = await db
        .select({ photoUrl: instituteMembers.photoUrl })
        .from(instituteMembers)
        .where(eq(instituteMembers.email, email))
        .limit(1);
      if (member?.photoUrl?.trim()) {
        photoUrl = member.photoUrl.trim();
      } else {
        const [owned] = await db
          .select({ photoUrl: institutes.photoUrl })
          .from(institutes)
          .where(eq(institutes.ownerEmail, email))
          .limit(1);
        photoUrl = owned?.photoUrl?.trim() || null;
      }
    } else if (session.portal === "A2A") {
      const [staff] = await db
        .select({ photoUrl: a2aStaffMembers.photoUrl })
        .from(a2aStaffMembers)
        .where(eq(a2aStaffMembers.email, email))
        .limit(1);
      photoUrl = staff?.photoUrl?.trim() || null;
    }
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
