import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/demo-session";
import { uploadToGcecCloudinary } from "@/lib/cloudinary";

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

  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Only PDF, JPG, PNG, or WEBP report cards/transcripts are allowed." },
      { status: 400 },
    );
  }

  let url = `pending-storage://gcec/students/${encodeURIComponent(file.name)}`;

  if (
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.API_KEY &&
    process.env.API_SECRET
  ) {
    try {
      const arrayBuf = await file.arrayBuffer();
      const base64 = Buffer.from(arrayBuf).toString("base64");
      const dataUri = `data:${file.type};base64,${base64}`;
      const uploaded = await uploadToGcecCloudinary(dataUri, {
        subFolder: "students",
        resourceType: "auto",
      });
      url = uploaded.secure_url;
    } catch {
      // Fallback to metadata record if Cloudinary credentials are incomplete
    }
  }

  return NextResponse.json({
    ok: true,
    transcript: {
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type,
      url,
    },
  });
}
