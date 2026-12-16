import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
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
    .where(eq(institutes.validationStatus, "VALIDATED"));

  return NextResponse.json({ institutes: rows });
}
