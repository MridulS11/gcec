import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "gcec-a2a-portal",
    timestamp: new Date().toISOString(),
  });
}
