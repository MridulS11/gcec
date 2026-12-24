import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { studentReferrals, studentSubmissions } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { resolveA2AContext } from "@/lib/a2a-rbac";
import { resolveInstituteContext } from "@/lib/institute-rbac";
import { getSignedCloudinaryDownloadUrl } from "@/lib/cloudinary";

function normalizeAssetUrl(url: string): string {
  return url.trim().split("?")[0]!.split("#")[0]!;
}

function collectUrlsFromValue(value: unknown, out: Set<string>): void {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      out.add(normalizeAssetUrl(trimmed));
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUrlsFromValue(item, out);
    return;
  }
  if (value && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) {
      collectUrlsFromValue(v, out);
    }
  }
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || (session.portal !== "A2A" && session.portal !== "INSTITUTE")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawUrl = req.nextUrl.searchParams.get("url") || "";
    const rawName = req.nextUrl.searchParams.get("name") || "document";

    if (session.portal === "A2A") {
      const ctx = await resolveA2AContext(
        session.email,
        session.role,
        session.name,
      );
      if (
        !ctx.isAuthorized ||
        (!ctx.isSuperAdmin &&
          !ctx.permissions.students.view &&
          !ctx.permissions.institutes.view)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } else {
      const instCtx = await resolveInstituteContext(session.email);
      if (
        !instCtx ||
        instCtx.institute.validationStatus !== "VALIDATED" ||
        !instCtx.permissions.referredStudents.view
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (!/\/gcec\/student\//i.test(rawUrl)) {
        return NextResponse.json(
          { error: "Institutes may only access student academic documents." },
          { status: 403 },
        );
      }

      // Enforce referral ownership: an institute may only proxy documents
      // belonging to students actually referred to that institute.
      const [referredRows, legacyRows] = await Promise.all([
        db
          .select({
            photoUrl: studentSubmissions.photoUrl,
            personalInfo: studentSubmissions.personalInfo,
            meritCredentials: studentSubmissions.meritCredentials,
            educationalInfo: studentSubmissions.educationalInfo,
          })
          .from(studentReferrals)
          .innerJoin(
            studentSubmissions,
            eq(studentReferrals.studentId, studentSubmissions.id),
          )
          .where(eq(studentReferrals.instituteId, instCtx.institute.id)),
        db
          .select({
            photoUrl: studentSubmissions.photoUrl,
            personalInfo: studentSubmissions.personalInfo,
            meritCredentials: studentSubmissions.meritCredentials,
            educationalInfo: studentSubmissions.educationalInfo,
          })
          .from(studentSubmissions)
          .where(eq(studentSubmissions.referredInstituteId, instCtx.institute.id)),
      ]);

      const allowedUrls = new Set<string>();
      for (const row of [...referredRows, ...legacyRows]) {
        collectUrlsFromValue(row.photoUrl, allowedUrls);
        collectUrlsFromValue(row.personalInfo, allowedUrls);
        collectUrlsFromValue(row.meritCredentials, allowedUrls);
        collectUrlsFromValue(row.educationalInfo, allowedUrls);
      }

      if (!allowedUrls.has(normalizeAssetUrl(rawUrl))) {
        return NextResponse.json(
          { error: "You may only access documents of students referred to your institute." },
          { status: 403 },
        );
      }
    }

    const signed = getSignedCloudinaryDownloadUrl(rawUrl);

    if (!signed) {
      return NextResponse.json(
        { error: "Invalid or unauthorized document URL." },
        { status: 400 },
      );
    }

    let upstream = await fetch(signed.primaryUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok && signed.fallbackUrl) {
      upstream = await fetch(signed.fallbackUrl, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
    }
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Unable to load document from storage." },
        { status: 502 },
      );
    }

    const bytes = await upstream.arrayBuffer();
    const safeName = rawName
      .replace(/[^\x20-\x7E]/g, "_")
      .replace(/["\\]/g, "_");
    const upstreamType = upstream.headers.get("content-type");
    const contentType =
      upstreamType && upstreamType !== "application/octet-stream"
        ? upstreamType
        : signed.ext === "pdf"
          ? "application/pdf"
          : signed.ext === "png"
            ? "image/png"
            : signed.ext === "jpg" || signed.ext === "jpeg"
              ? "image/jpeg"
              : signed.ext === "webp"
                ? "image/webp"
                : "application/octet-stream";

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `inline; filename="${safeName}"`,
        "Cache-Control": "private, max-age=300",
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Security-Policy": "frame-ancestors 'self'",
      },
    });
  } catch (err) {
    console.error("Document proxy error:", err);
    return NextResponse.json(
      { error: "Unexpected error while loading document." },
      { status: 500 },
    );
  }
}
