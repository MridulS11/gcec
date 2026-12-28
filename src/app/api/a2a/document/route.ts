import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  a2aDepartments,
  institutes,
  studentReferrals,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { resolveA2AContext } from "@/lib/a2a-rbac";
import { resolveInstituteContext } from "@/lib/institute-rbac";
import {
  extractGcecCloudinaryImagePublicId,
  getSignedCloudinaryDownloadUrl,
} from "@/lib/cloudinary";

function sanitizeFolderId(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "user"
  );
}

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
  if (
    !session ||
    (session.portal !== "A2A" &&
      session.portal !== "INSTITUTE" &&
      session.portal !== "STUDENT")
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawUrl = req.nextUrl.searchParams.get("url") || "";
    const rawName = req.nextUrl.searchParams.get("name") || "document";

    const authError = await (async (): Promise<NextResponse | null> => {
      if (session.portal === "STUDENT") {
        if (!/\/gcec\/student\//i.test(rawUrl)) {
          return NextResponse.json(
            { error: "Students may only access their own uploaded files." },
            { status: 403 },
          );
        }
        const normalizedEmail = session.email.trim().toLowerCase();
        return withSessionRls(session, async () => {
          const [student] = await db
            .select({
              applicantId: studentSubmissions.applicantId,
              photoUrl: studentSubmissions.photoUrl,
              personalInfo: studentSubmissions.personalInfo,
              meritCredentials: studentSubmissions.meritCredentials,
              educationalInfo: studentSubmissions.educationalInfo,
            })
            .from(studentSubmissions)
            .where(eq(studentSubmissions.email, normalizedEmail))
            .limit(1);

          const allowedUrls = new Set<string>();
          if (student) {
            collectUrlsFromValue(student.photoUrl, allowedUrls);
            collectUrlsFromValue(student.personalInfo, allowedUrls);
            collectUrlsFromValue(student.meritCredentials, allowedUrls);
            collectUrlsFromValue(student.educationalInfo, allowedUrls);
          }

          const fallbackId = sanitizeFolderId(
            session.userId || normalizedEmail.split("@")[0] || "user",
          );
          const allowedPrefixes = [`gcec/student/${fallbackId}/`];
          if (student?.applicantId) {
            allowedPrefixes.push(
              `gcec/student/${sanitizeFolderId(student.applicantId)}/`,
            );
          }

          const publicId = extractGcecCloudinaryImagePublicId(rawUrl);
          const matchesPrefix =
            publicId !== null &&
            allowedPrefixes.some((p) =>
              publicId.toLowerCase().startsWith(p.toLowerCase()),
            );

          if (!allowedUrls.has(normalizeAssetUrl(rawUrl)) && !matchesPrefix) {
            return NextResponse.json(
              { error: "You may only access your own files." },
              { status: 403 },
            );
          }
          return null;
        });
      }

      if (session.portal === "A2A") {
        return withSessionRls(session, async () => {
          const ctx = await resolveA2AContext(
            session.email,
            session.role,
            session.name,
          );
          if (!ctx.isAuthorized) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
          }

          const rawStudentId = Number(req.nextUrl.searchParams.get("studentId"));
          const studentId =
            Number.isInteger(rawStudentId) && rawStudentId > 0
              ? rawStudentId
              : null;
          const rawInstituteId = Number(
            req.nextUrl.searchParams.get("instituteId"),
          );
          const instituteId =
            Number.isInteger(rawInstituteId) && rawInstituteId > 0
              ? rawInstituteId
              : null;

          if (/\/gcec\/student\//i.test(rawUrl)) {
            if (!ctx.isSuperAdmin && !ctx.permissions.students.view) {
              return NextResponse.json(
                { error: "You do not have permission to view student documents." },
                { status: 403 },
              );
            }

            const rows = studentId
              ? await db
                  .select({
                    photoUrl: studentSubmissions.photoUrl,
                    personalInfo: studentSubmissions.personalInfo,
                    meritCredentials: studentSubmissions.meritCredentials,
                    educationalInfo: studentSubmissions.educationalInfo,
                  })
                  .from(studentSubmissions)
                  .where(eq(studentSubmissions.id, studentId))
              : await db
                  .select({
                    photoUrl: studentSubmissions.photoUrl,
                    personalInfo: studentSubmissions.personalInfo,
                    meritCredentials: studentSubmissions.meritCredentials,
                    educationalInfo: studentSubmissions.educationalInfo,
                  })
                  .from(studentSubmissions);

            let allowedRegionTokens: string[] = [];
            if (!ctx.isSuperAdmin && ctx.scopedDepartmentIds.length > 0) {
              const deptRows = await db
                .select({ regionOrCountryScope: a2aDepartments.regionOrCountryScope })
                .from(a2aDepartments)
                .where(inArray(a2aDepartments.id, ctx.scopedDepartmentIds));
              const tokens = new Set<string>();
              for (const d of deptRows) {
                const raw = d.regionOrCountryScope?.trim();
                if (!raw) continue;
                for (const part of raw.split(",")) {
                  const cleaned = part.trim().toLowerCase();
                  if (cleaned && cleaned !== "all" && cleaned !== "global") {
                    tokens.add(cleaned);
                  }
                }
              }
              allowedRegionTokens = Array.from(tokens);
            }
            const scopedRows =
              allowedRegionTokens.length > 0
                ? rows.filter((row) => {
                    const pInfo = row.personalInfo as Record<string, unknown> | null;
                    const nationality =
                      typeof pInfo?.nationality === "string"
                        ? pInfo.nationality.trim().toLowerCase()
                        : "";
                    return allowedRegionTokens.some(
                      (token) => nationality === token || nationality.includes(token),
                    );
                  })
                : rows;

            const allowedUrls = new Set<string>();
            for (const row of scopedRows) {
              collectUrlsFromValue(row.photoUrl, allowedUrls);
              collectUrlsFromValue(row.personalInfo, allowedUrls);
              collectUrlsFromValue(row.meritCredentials, allowedUrls);
              collectUrlsFromValue(row.educationalInfo, allowedUrls);
            }

            if (!allowedUrls.has(normalizeAssetUrl(rawUrl))) {
              return NextResponse.json(
                { error: "Document not found in an authorized student record." },
                { status: 403 },
              );
            }
            return null;
          }

          if (/\/gcec\/institute\//i.test(rawUrl)) {
            if (!ctx.isSuperAdmin && !ctx.permissions.institutes.view) {
              return NextResponse.json(
                { error: "You do not have permission to view institute documents." },
                { status: 403 },
              );
            }

            const rows = instituteId
              ? await db
                  .select({
                    photoUrl: institutes.photoUrl,
                    documents: institutes.documents,
                    customSections: institutes.customSections,
                  })
                  .from(institutes)
                  .where(eq(institutes.id, instituteId))
              : await db
                  .select({
                    photoUrl: institutes.photoUrl,
                    documents: institutes.documents,
                    customSections: institutes.customSections,
                  })
                  .from(institutes);

            const allowedUrls = new Set<string>();
            for (const row of rows) {
              collectUrlsFromValue(row.photoUrl, allowedUrls);
              collectUrlsFromValue(row.documents, allowedUrls);
              collectUrlsFromValue(row.customSections, allowedUrls);
            }

            if (!allowedUrls.has(normalizeAssetUrl(rawUrl))) {
              return NextResponse.json(
                { error: "Document not found in an authorized institute record." },
                { status: 403 },
              );
            }
            return null;
          }

          if (!ctx.isSuperAdmin) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
          }
          return null;
        });
      }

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

      return withSessionRls(
        session,
        async () => {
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
          return null;
        },
        { instituteId: instCtx.institute.id },
      );
    })();

    if (authError) return authError;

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
        "Cache-Control": "private, no-store",
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Security-Policy":
          "default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; object-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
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
