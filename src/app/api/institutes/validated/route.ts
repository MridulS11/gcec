import { NextRequest, NextResponse } from "next/server";
import { and, asc, count, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { withRlsContext } from "@/db/rls";
import { institutes } from "@/db/schema";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";

export async function GET(req: NextRequest) {
  const { page, pageSize, offset, pattern, isPaginated } =
    parsePaginationParams(req.nextUrl.searchParams, { defaultPageSize: 10 });

  const baseCond = and(
    eq(institutes.validationStatus, "VALIDATED"),
    eq(institutes.isActive, true),
  );

  if (!isPaginated) {
    const rows = await withRlsContext({ mode: "public_read" }, () =>
      db
        .select({
          id: institutes.id,
          instituteCode: institutes.instituteCode,
          name: institutes.name,
          countryCode: institutes.countryCode,
          stateCode: institutes.stateCode,
          cityCode: institutes.cityCode,
        })
        .from(institutes)
        .where(baseCond)
        .orderBy(asc(institutes.name)),
    );

    return NextResponse.json({ institutes: rows });
  }

  const searchCond = pattern
    ? or(
        ilike(institutes.name, pattern),
        ilike(institutes.instituteCode, pattern),
        ilike(institutes.city, pattern),
        ilike(institutes.state, pattern),
        ilike(institutes.country, pattern),
      )
    : undefined;

  const whereClause = searchCond ? and(baseCond, searchCond) : baseCond;

  const [[totalRow], rows] = await withRlsContext({ mode: "public_read" }, () =>
    Promise.all([
      db.select({ total: count() }).from(institutes).where(whereClause),
      db
        .select({
          id: institutes.id,
          instituteCode: institutes.instituteCode,
          name: institutes.name,
          countryCode: institutes.countryCode,
          stateCode: institutes.stateCode,
          cityCode: institutes.cityCode,
        })
        .from(institutes)
        .where(whereClause)
        .orderBy(asc(institutes.name), asc(institutes.id))
        .limit(pageSize)
        .offset(offset),
    ]),
  );

  return NextResponse.json({
    institutes: rows,
    pagination: buildPaginationMeta(page, pageSize, Number(totalRow?.total ?? 0)),
  });
}
