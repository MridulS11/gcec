import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/demo-session";
import {
  getMissingCloudinaryVars,
  uploadToGcecCloudinary,
} from "@/lib/cloudinary";
import { detectFileMimeFromMagicBytes } from "@/lib/file-magic";
import { consumeRateLimit } from "@/lib/rate-limit";
import { checkWriteBurstGuard } from "@/lib/request-guards";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const burst = await checkWriteBurstGuard({
    key: `student-upload:${session.userId}`,
    maxInWindow: 5,
    windowSec: 10,
  });
  if (!burst.allowed) {
    return NextResponse.json(
      { error: "Too many concurrent uploads. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(burst.retryAfterSec) } },
    );
  }

  const uploadLimit = await consumeRateLimit({
    key: `user:student-upload:${session.userId}`,
    maxAttempts: 30,
    windowSec: 900,
    lockoutSec: 900,
  });
  if (!uploadLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many file uploads. Please try again later.",
        retryAfterSec: uploadLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(uploadLimit.retryAfterSec) },
      },
    );
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: `Transcript "${file.name}" exceeds the 5 MB maximum limit.` },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectFileMimeFromMagicBytes(buffer);
  if (!detectedMime || !ALLOWED_TYPES.has(detectedMime)) {
    return NextResponse.json(
      { error: "Only real PDF, JPG, PNG, or WEBP report cards/transcripts are allowed." },
      { status: 400 },
    );
  }

  const missing = getMissingCloudinaryVars();
  if (missing.length > 0) {
    return NextResponse.json(
      {
        error: `File storage is not fully configured. Missing: ${missing.join(", ")}.`,
      },
      { status: 503 },
    );
  }

  let url: string;
  try {
    const base64 = buffer.toString("base64");
    const dataUri = `data:${detectedMime};base64,${base64}`;
    const uploaded = await uploadToGcecCloudinary(dataUri, {
      subFolder: "student",
      resourceType: "auto",
      type: "authenticated",
    });
    url = uploaded.secure_url;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown Cloudinary error";
    console.error("Student upload failed:", err);
    return NextResponse.json(
      { error: `Cloudinary upload failed: ${message}` },
      { status: 502 },
    );
  }

  return NextResponse.json({
    ok: true,
    transcript: {
      name: file.name,
      sizeBytes: file.size,
      mimeType: detectedMime,
      url,
    },
  });
}
