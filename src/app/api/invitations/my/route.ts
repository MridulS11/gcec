import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { instituteInvitations, institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ invitations: [] });
  }

  const rows = await db
    .select({
      id: instituteInvitations.id,
      designation: instituteInvitations.designation,
      status: instituteInvitations.status,
      createdAt: instituteInvitations.createdAt,
      instituteName: institutes.name,
      instituteCode: institutes.instituteCode,
      address: institutes.address,
      cityCode: institutes.cityCode,
      stateCode: institutes.stateCode,
      countryCode: institutes.countryCode,
    })
    .from(instituteInvitations)
    .innerJoin(institutes, eq(instituteInvitations.instituteId, institutes.id))
    .where(
      and(
        eq(instituteInvitations.invitedEmail, session.email.toLowerCase()),
        eq(instituteInvitations.status, "PENDING"),
      ),
    )
    .orderBy(desc(instituteInvitations.createdAt));

  return NextResponse.json({
    invitations: rows.map((r) => ({
      id: r.id,
      designation: r.designation,
      instituteName: r.instituteName,
      instituteCode: r.instituteCode,
      location:
        r.address || `${r.cityCode}, ${r.stateCode}, ${r.countryCode}`,
    })),
  });
}

const RespondSchema = z.object({
  invitationId: z.number().int().positive(),
  action: z.enum(["ACCEPT", "REJECT"]),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = RespondSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const nextStatus = parsed.data.action === "ACCEPT" ? "ACCEPTED" : "REJECTED";

  const [updated] = await db
    .update(instituteInvitations)
    .set({
      status: nextStatus,
      respondedAt: new Date(),
    })
    .where(
      and(
        eq(instituteInvitations.id, parsed.data.invitationId),
        eq(instituteInvitations.invitedEmail, session.email.toLowerCase()),
        eq(instituteInvitations.status, "PENDING"),
      ),
    )
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Invitation not found or already responded." },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true, status: nextStatus });
}
