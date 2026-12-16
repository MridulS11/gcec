import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { instituteInvitations, institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";

const InviteSchema = z.object({
  invitedEmail: z.string().email(),
  designation: z.string().min(2).max(80),
  departmentId: z.number().int().positive().optional(),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "INSTITUTE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [institute] = await db
    .select()
    .from(institutes)
    .where(eq(institutes.ownerEmail, session.email))
    .limit(1);

  if (!institute || institute.validationStatus !== "VALIDATED") {
    return NextResponse.json(
      { error: "Only validated institutes can send member invites." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = InviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid invite details" },
      { status: 400 },
    );
  }

  const [created] = await db
    .insert(instituteInvitations)
    .values({
      instituteId: institute.id,
      departmentId: parsed.data.departmentId ?? null,
      invitedEmail: parsed.data.invitedEmail.trim().toLowerCase(),
      designation: parsed.data.designation.trim(),
      invitedByEmail: session.email,
      status: "PENDING",
    })
    .returning();

  return NextResponse.json({ ok: true, invitation: created });
}
