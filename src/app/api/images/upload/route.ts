import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/db";
import {
  a2aStaffMembers,
  instituteMembers,
  institutes,
  studentSubmissions,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import {
  deleteProcessedImageSetsByUrls,
  getMissingCloudinaryVars,
  uploadProcessedImageSet,
} from "@/lib/cloudinary";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_SLOTS = new Set([
  "student_photo",
  "institute_banner",
  "staff_photo",
  "institute_section_image",
]);

type UploadSlot =
  | "student_photo"
  | "institute_banner"
  | "staff_photo"
  | "institute_section_image";

function sanitizeFolderId(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "user"
  );
}

async function resolveUploaderIdentity(
  portal: string,
  slot: UploadSlot,
  email: string,
  userId: string,
): Promise<{ scope: "student" | "institute" | "staff"; uploaderId: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  const fallback = sanitizeFolderId(userId || normalizedEmail.split("@")[0] || "user");

  try {
    return await withDbRetry(async () => {
      if (slot === "student_photo" || portal === "STUDENT") {
        const [student] = await db
          .select({ applicantId: studentSubmissions.applicantId })
          .from(studentSubmissions)
          .where(eq(studentSubmissions.email, normalizedEmail))
          .limit(1);
        return {
          scope: "student" as const,
          uploaderId: sanitizeFolderId(student?.applicantId || fallback),
        };
      }

      if (slot === "institute_banner" || slot === "institute_section_image") {
        const [owned] = await db
          .select({ instituteCode: institutes.instituteCode })
          .from(institutes)
          .where(eq(institutes.ownerEmail, normalizedEmail))
          .limit(1);
        if (owned?.instituteCode) {
          return {
            scope: "institute" as const,
            uploaderId: sanitizeFolderId(owned.instituteCode),
          };
        }
        const [member] = await db
          .select({ instituteId: instituteMembers.instituteId })
          .from(instituteMembers)
          .where(eq(instituteMembers.email, normalizedEmail))
          .limit(1);
        if (member) {
          const [inst] = await db
            .select({ instituteCode: institutes.instituteCode })
            .from(institutes)
            .where(eq(institutes.id, member.instituteId))
            .limit(1);
          if (inst?.instituteCode) {
            return {
              scope: "institute" as const,
              uploaderId: sanitizeFolderId(inst.instituteCode),
            };
          }
        }
        return { scope: "institute" as const, uploaderId: fallback };
      }

      if (portal === "A2A") {
        const [staff] = await db
          .select({ staffCode: a2aStaffMembers.staffCode })
          .from(a2aStaffMembers)
          .where(eq(a2aStaffMembers.email, normalizedEmail))
          .limit(1);
        return {
          scope: "staff" as const,
          uploaderId: sanitizeFolderId(staff?.staffCode || fallback),
        };
      }

      const [instMember] = await db
        .select({ memberCode: instituteMembers.memberCode })
        .from(instituteMembers)
        .where(eq(instituteMembers.email, normalizedEmail))
        .limit(1);
      return {
        scope: "staff" as const,
        uploaderId: sanitizeFolderId(instMember?.memberCode || fallback),
      };
    });
  } catch {
    const scope =
      slot === "student_photo"
        ? "student"
        : slot === "institute_banner"
          ? "institute"
          : "staff";
    return { scope, uploaderId: fallback };
  }
}

async function fileToDataUri(file: File | Blob, fallbackMime: string): Promise<string> {
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = file.type && ALLOWED_IMAGE_TYPES.has(file.type) ? file.type : fallbackMime;
  return `data:${mime};base64,${buf.toString("base64")}`;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData().catch(() => null);
  const original = formData?.get("original");
  const processed = formData?.get("processed");
  const rawSlot = String(formData?.get("slot") ?? "");

  if (!ALLOWED_SLOTS.has(rawSlot)) {
    return NextResponse.json({ error: "Invalid image slot." }, { status: 400 });
  }
  const slot = rawSlot as UploadSlot;

  const allowedByPortal: Record<string, UploadSlot[]> = {
    STUDENT: ["student_photo"],
    INSTITUTE: ["institute_banner", "staff_photo", "institute_section_image"],
    A2A: ["staff_photo"],
  };
  if (!allowedByPortal[session.portal]?.includes(slot)) {
    return NextResponse.json(
      { error: "Not permitted to upload this image type." },
      { status: 403 },
    );
  }

  if (!(original instanceof File) || !(processed instanceof Blob)) {
    return NextResponse.json(
      { error: "Both original and processed images are required." },
      { status: 400 },
    );
  }

  if (original.size > MAX_FILE_BYTES || processed.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "Image exceeds the 5 MB maximum size limit." },
      { status: 400 },
    );
  }

  if (!ALLOWED_IMAGE_TYPES.has(original.type)) {
    return NextResponse.json(
      { error: "Original image must be JPG, PNG, or WEBP." },
      { status: 400 },
    );
  }

  if (processed.type && !ALLOWED_IMAGE_TYPES.has(processed.type)) {
    return NextResponse.json(
      { error: "Processed image must be JPG, PNG, or WEBP." },
      { status: 400 },
    );
  }

  const missing = getMissingCloudinaryVars();
  if (missing.length > 0) {
    return NextResponse.json(
      {
        error: `Image storage is not fully configured. Missing: ${missing.join(", ")}.`,
      },
      { status: 503 },
    );
  }

  try {
    const [{ scope, uploaderId }, originalDataUri, processedDataUri] =
      await Promise.all([
        resolveUploaderIdentity(session.portal, slot, session.email, session.userId),
        fileToDataUri(original, original.type),
        fileToDataUri(processed, "image/webp"),
      ]);

    const result = await uploadProcessedImageSet({
      originalDataUri,
      processedDataUri,
      scope,
      uploaderId,
      slot,
    });

    return NextResponse.json({
      ok: true,
      folder: result.folder,
      uploaderId: result.uploaderId,
      url: result.webpUrl,
      images: {
        originalUrl: result.originalUrl,
        processedUrl: result.processedUrl,
        webpUrl: result.webpUrl,
        thumbnailUrl: result.thumbnailUrl,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown Cloudinary error";
    console.error("Image processing pipeline failed:", err);
    return NextResponse.json(
      { error: `Image upload failed: ${message}` },
      { status: 502 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    url?: unknown;
    urls?: unknown;
  } | null;

  const collected: string[] = [];
  if (typeof body?.url === "string" && body.url.trim()) {
    collected.push(body.url.trim());
  }
  if (Array.isArray(body?.urls)) {
    for (const item of body.urls) {
      if (typeof item === "string" && item.trim()) {
        collected.push(item.trim());
      }
    }
  }

  const urls = Array.from(new Set(collected)).slice(0, 30);
  if (urls.length === 0) {
    return NextResponse.json({ ok: true, deleted: [] });
  }

  if (getMissingCloudinaryVars().length > 0) {
    return NextResponse.json({ ok: true, deleted: [], skipped: true });
  }

  const allowedByPortal: Record<string, string[]> = {
    STUDENT: ["gcec/student/"],
    INSTITUTE: ["gcec/institute/", "gcec/staff/"],
    A2A: ["gcec/"],
  };
  const allowedPrefixes = allowedByPortal[session.portal];
  if (!allowedPrefixes) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await deleteProcessedImageSetsByUrls(urls, allowedPrefixes);
  return NextResponse.json({ ok: true, deleted: result.deleted });
}
