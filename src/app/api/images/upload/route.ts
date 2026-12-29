import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/db";
import { withSessionRls } from "@/db/rls";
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
  sanitizeFolderId,
  uploadProcessedImageSet,
} from "@/lib/cloudinary";
import { isInstituteTopAdmin, resolveInstituteContext } from "@/lib/institute-rbac";
import { detectFileMimeFromMagicBytes } from "@/lib/file-magic";
import { consumeRateLimit } from "@/lib/rate-limit";
import { checkWriteBurstGuard } from "@/lib/request-guards";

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
      const safePortal =
        portal === "STUDENT" || portal === "INSTITUTE" || portal === "A2A"
          ? portal
          : "STUDENT";
      return withSessionRls({ userId, email: normalizedEmail, portal: safePortal }, async () => {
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

async function bufferToDataUri(buf: Buffer, mime: string): Promise<string> {
  return `data:${mime};base64,${buf.toString("base64")}`;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const burst = await checkWriteBurstGuard({
    key: `img-upload:${session.userId}`,
    maxInWindow: 6,
    windowSec: 10,
  });
  if (!burst.allowed) {
    return NextResponse.json(
      { error: "Too many concurrent image uploads. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(burst.retryAfterSec) } },
    );
  }

  const uploadLimit = await consumeRateLimit({
    key: `user:img-upload:${session.userId}`,
    maxAttempts: 40,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!uploadLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many image uploads. Please try again later.",
        retryAfterSec: uploadLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(uploadLimit.retryAfterSec) },
      },
    );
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

  if (
    session.portal === "INSTITUTE" &&
    (slot === "institute_banner" || slot === "institute_section_image")
  ) {
    const instCtx = await resolveInstituteContext(session.email).catch(
      () => null,
    );
    if (instCtx) {
      const canEditInstitutePage =
        instCtx.isSuperAdmin ||
        isInstituteTopAdmin(instCtx) ||
        (instCtx.permissions.departments.manage &&
          instCtx.scopedDepartmentIds.length === 0);
      if (!canEditInstitutePage) {
        return NextResponse.json(
          {
            error:
              "You do not have permission to upload or overwrite institute images.",
          },
          { status: 403 },
        );
      }
    } else if (slot === "institute_section_image") {
      return NextResponse.json(
        {
          error:
            "You do not have permission to upload institute page section images before onboarding.",
        },
        { status: 403 },
      );
    }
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

  const [originalBuf, processedBuf] = await Promise.all([
    original.arrayBuffer().then((b) => Buffer.from(b)),
    processed.arrayBuffer().then((b) => Buffer.from(b)),
  ]);
  const detectedOriginalMime = detectFileMimeFromMagicBytes(originalBuf);
  const detectedProcessedMime = detectFileMimeFromMagicBytes(processedBuf);
  if (
    !detectedOriginalMime ||
    !ALLOWED_IMAGE_TYPES.has(detectedOriginalMime) ||
    !detectedProcessedMime ||
    !ALLOWED_IMAGE_TYPES.has(detectedProcessedMime)
  ) {
    return NextResponse.json(
      { error: "Invalid image file content. Only real JPG, PNG, or WEBP files are allowed." },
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
        bufferToDataUri(originalBuf, detectedOriginalMime),
        bufferToDataUri(processedBuf, detectedProcessedMime),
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

  // Scope deletion strictly to the authenticated caller's own folder prefix(es)
  // so users cannot delete other students', institutes', or staff members' assets.
  const fallbackId = sanitizeFolderId(
    session.userId || session.email.trim().toLowerCase().split("@")[0] || "user",
  );
  const allowedPrefixes: string[] = [];

  if (session.portal === "STUDENT") {
    const identity = await resolveUploaderIdentity(
      "STUDENT",
      "student_photo",
      session.email,
      session.userId,
    );
    allowedPrefixes.push(`gcec/student/${identity.uploaderId}/`);
    if (fallbackId !== identity.uploaderId) {
      allowedPrefixes.push(`gcec/student/${fallbackId}/`);
    }
  } else if (session.portal === "INSTITUTE") {
    const staffIdentity = await resolveUploaderIdentity(
      "INSTITUTE",
      "staff_photo",
      session.email,
      session.userId,
    );
    allowedPrefixes.push(`gcec/staff/${staffIdentity.uploaderId}/`);
    if (fallbackId !== staffIdentity.uploaderId) {
      allowedPrefixes.push(`gcec/staff/${fallbackId}/`);
    }

    const instCtx = await resolveInstituteContext(session.email).catch(() => null);
    if (
      instCtx &&
      (isInstituteTopAdmin(instCtx) ||
        instCtx.isSuperAdmin ||
        (instCtx.permissions.departments.manage &&
          instCtx.scopedDepartmentIds.length === 0))
    ) {
      const instCode = sanitizeFolderId(instCtx.institute.instituteCode);
      allowedPrefixes.push(`gcec/institute/${instCode}/`);
    }
  } else if (session.portal === "A2A") {
    const staffIdentity = await resolveUploaderIdentity(
      "A2A",
      "staff_photo",
      session.email,
      session.userId,
    );
    allowedPrefixes.push(`gcec/staff/${staffIdentity.uploaderId}/`);
    if (fallbackId !== staffIdentity.uploaderId) {
      allowedPrefixes.push(`gcec/staff/${fallbackId}/`);
    }
  } else {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await deleteProcessedImageSetsByUrls(urls, allowedPrefixes);
  return NextResponse.json({ ok: true, deleted: result.deleted });
}
