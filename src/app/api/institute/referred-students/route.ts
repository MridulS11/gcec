import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { studentSubmissions } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { resolveInstituteContext } from "@/lib/institute-rbac";

export async function GET() {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await resolveInstituteContext(session.email);
  if (!ctx || ctx.institute.validationStatus !== "VALIDATED") {
    return NextResponse.json({ students: [] });
  }

  if (!ctx.permissions.referredStudents.view) {
    return NextResponse.json(
      { error: "You do not have permission to view referred students." },
      { status: 403 },
    );
  }

  const referred = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.referredInstituteId, ctx.institute.id))
    .orderBy(desc(studentSubmissions.referredAt));

  return NextResponse.json({ students: referred });
}
