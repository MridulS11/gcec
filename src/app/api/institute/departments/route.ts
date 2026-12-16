import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { instituteDepartments, institutes } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";

const DeptSchema = z.object({
  code: z.string().min(2).max(16),
  name: z.string().min(2).max(120),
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
      { error: "Institute must be validated by A2A Admin before adding departments." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = DeptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid department details" }, { status: 400 });
  }

  const [created] = await db
    .insert(instituteDepartments)
    .values({
      instituteId: institute.id,
      code: parsed.data.code.trim().toUpperCase(),
      name: parsed.data.name.trim(),
    })
    .returning();

  return NextResponse.json({ ok: true, department: created });
}
