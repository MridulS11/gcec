import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  instituteInvitations,
  institutes,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let [institute] = await db
    .select()
    .from(institutes)
    .where(eq(institutes.ownerEmail, session.email))
    .limit(1);

  if (!institute) {
    const [acceptedInvite] = await db
      .select()
      .from(instituteInvitations)
      .where(
        and(
          eq(instituteInvitations.invitedEmail, session.email),
          eq(instituteInvitations.status, "ACCEPTED"),
        ),
      )
      .orderBy(desc(instituteInvitations.respondedAt))
      .limit(1);

    if (acceptedInvite) {
      const [invitedInst] = await db
        .select()
        .from(institutes)
        .where(eq(institutes.id, acceptedInvite.instituteId))
        .limit(1);
      institute = invitedInst;
    }
  }

  if (!institute || institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({ students: [] });
  }

  const referred = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.referredInstituteId, institute.id))
    .orderBy(desc(studentSubmissions.referredAt));

  return NextResponse.json({ students: referred });
}
