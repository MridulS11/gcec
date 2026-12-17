import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/demo-session";
import { resolveA2AContext } from "@/lib/a2a-rbac";
import { getSignedCloudinaryDownloadUrl } from "@/lib/cloudinary";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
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

    const rawUrl = req.nextUrl.searchParams.get("url") || "";
    const rawName = req.nextUrl.searchParams.get("name") || "document";
    const signed = getSignedCloudinaryDownloadUrl(rawUrl);

    if (!signed) {
      return NextResponse.json(
        { error: "Invalid or unauthorized document URL." },
        { status: 400 },
      );
    }

    let upstream = await fetch(signed.primaryUrl, { cache: "no-store" });
    if (!upstream.ok && signed.fallbackUrl) {
      upstream = await fetch(signed.fallbackUrl, { cache: "no-store" });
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
