import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { institutes } from "@/db/schema";

export async function GET() {
  const rows = await db
    .select({
      id: institutes.id,
      instituteCode: institutes.instituteCode,
      name: institutes.name,
      countryCode: institutes.countryCode,
      stateCode: institutes.stateCode,
      cityCode: institutes.cityCode,
    })
    .from(institutes)
    .where(
      and(
        eq(institutes.validationStatus, "VALIDATED"),
        eq(institutes.isActive, true),
      ),
    );

  return NextResponse.json({ institutes: rows });
}
