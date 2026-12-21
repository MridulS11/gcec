import { v2 as cloudinary } from "cloudinary";

const ROOT_FOLDER = "gcec";

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function resolveCloudinaryCredentials(): CloudinaryCredentials {
  const rawUrl = process.env.CLOUDINARY_URL?.trim();
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === "cloudinary:") {
        return {
          cloudName: decodeURIComponent(parsed.hostname),
          apiKey: decodeURIComponent(parsed.username),
          apiSecret: decodeURIComponent(parsed.password),
        };
      }
    } catch {
      // Fall through to individual env vars
    }
  }

  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "",
    apiKey:
      (process.env.API_KEY ?? process.env.CLOUDINARY_API_KEY)?.trim() ?? "",
    apiSecret:
      (process.env.API_SECRET ?? process.env.CLOUDINARY_API_SECRET)?.trim() ??
      "",
  };
}

export function getMissingCloudinaryVars(): string[] {
  const creds = resolveCloudinaryCredentials();
  const missing: string[] = [];
  if (!creds.cloudName) missing.push("CLOUDINARY_CLOUD_NAME");
  if (!creds.apiKey) missing.push("API_KEY (or CLOUDINARY_API_KEY)");
  if (!creds.apiSecret) missing.push("API_SECRET (or CLOUDINARY_API_SECRET)");
  return missing;
}

export function isCloudinaryConfigured(): boolean {
  return getMissingCloudinaryVars().length === 0;
}

function resolveGcecFolder(subFolder?: string): string {
  if (!subFolder) return ROOT_FOLDER;
  const cleaned = subFolder
    .replace(/^\/+|\/+$/g, "")
    .replace(/^gcec\/?/i, "");
  return cleaned ? `${ROOT_FOLDER}/${cleaned}` : ROOT_FOLDER;
}

/**
 * Generate signed upload parameters for direct browser-to-Cloudinary uploads,
 * strictly scoped to the `gcec` folder.
 */
export function createCloudinaryUploadSignature(subFolder?: string) {
  const creds = resolveCloudinaryCredentials();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = resolveGcecFolder(subFolder);

  const paramsToSign = {
    folder,
    timestamp,
  };

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    creds.apiSecret,
  );

  return {
    cloudName: creds.cloudName,
    apiKey: creds.apiKey,
    folder,
    timestamp,
    signature,
  };
}

/**
 * Server-side upload helper strictly scoped to the `gcec` folder.
 */
export async function uploadToGcecCloudinary(
  file: string,
  options?: {
    subFolder?: string;
    publicId?: string;
    resourceType?: "auto" | "image" | "video" | "raw";
    format?: string;
    overwrite?: boolean;
    uniqueFilename?: boolean;
    useFilename?: boolean;
    transformation?: Record<string, unknown>[];
  },
) {
  const missing = getMissingCloudinaryVars();
  if (missing.length > 0) {
    throw new Error(
      `Cloudinary is missing required environment variable(s): ${missing.join(", ")}`,
    );
  }

  const creds = resolveCloudinaryCredentials();
  cloudinary.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret,
    secure: true,
  });

  const folder = resolveGcecFolder(options?.subFolder);
  return cloudinary.uploader.upload(file, {
    folder,
    asset_folder: folder,
    public_id: options?.publicId,
    use_filename: options?.useFilename ?? true,
    unique_filename: options?.uniqueFilename ?? true,
    overwrite: options?.overwrite,
    format: options?.format,
    transformation: options?.transformation,
    resource_type: options?.resourceType ?? "auto",
  });
}

export interface ProcessedImageSetResult {
  folder: string;
  uploaderId: string;
  originalUrl: string;
  processedUrl: string;
  webpUrl: string;
  thumbnailUrl: string;
}

/**
 * Stores 4 assets inside `gcec/<scope>/<uploaderId>/`:
 *   1. `<slot>-original`  — untouched original upload for future re-editing
 *   2. `<slot>-processed` — cropped/positioned/rotated image from the editor
 *   3. `<slot>-webp`      — converted WebP delivery asset
 *   4. `<slot>-thumbnail` — resized WebP thumbnail for compact UI areas
 */
export async function uploadProcessedImageSet(params: {
  originalDataUri: string;
  processedDataUri: string;
  scope: "student" | "institute" | "staff";
  uploaderId: string;
  slot:
    | "student_photo"
    | "institute_banner"
    | "staff_photo"
    | "institute_section_image";
}): Promise<ProcessedImageSetResult> {
  const safeId =
    params.uploaderId
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "unknown";

  const subFolder = `${params.scope}/${safeId}`;
  const fullFolder = resolveGcecFolder(subFolder);
  const isBanner =
    params.slot === "institute_banner" ||
    params.slot === "institute_section_image";
  const thumbWidth = isBanner ? 400 : 160;
  const thumbHeight = isBanner ? 250 : 160;
  const assetPrefix =
    params.slot === "institute_section_image"
      ? `section-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      : params.slot;

  const original = await uploadToGcecCloudinary(params.originalDataUri, {
    subFolder,
    publicId: `${assetPrefix}-original`,
    resourceType: "image",
    overwrite: true,
    useFilename: false,
    uniqueFilename: false,
  });

  const processed = await uploadToGcecCloudinary(params.processedDataUri, {
    subFolder,
    publicId: `${assetPrefix}-processed`,
    resourceType: "image",
    overwrite: true,
    useFilename: false,
    uniqueFilename: false,
  });

  const webp = await uploadToGcecCloudinary(params.processedDataUri, {
    subFolder,
    publicId: `${assetPrefix}-webp`,
    resourceType: "image",
    format: "webp",
    overwrite: true,
    useFilename: false,
    uniqueFilename: false,
    transformation: [{ quality: "auto:good" }],
  });

  const thumbnail = await uploadToGcecCloudinary(params.processedDataUri, {
    subFolder,
    publicId: `${assetPrefix}-thumbnail`,
    resourceType: "image",
    format: "webp",
    overwrite: true,
    useFilename: false,
    uniqueFilename: false,
    transformation: [
      {
        width: thumbWidth,
        height: thumbHeight,
        crop: "fill",
        quality: "auto:good",
      },
    ],
  });

  return {
    folder: fullFolder,
    uploaderId: safeId,
    originalUrl: original.secure_url,
    processedUrl: processed.secure_url,
    webpUrl: webp.secure_url,
    thumbnailUrl: thumbnail.secure_url,
  };
}

/**
 * Generate a short-lived signed Cloudinary API download URL for an existing
 * asset inside our configured cloud and `gcec/` folder. Prevents 401 ACL
 * errors when Cloudinary restricts unauthenticated PDF delivery.
 */
export function getSignedCloudinaryDownloadUrl(rawUrl: string): {
  primaryUrl: string;
  fallbackUrl?: string;
  ext: string;
} | null {
  const missing = getMissingCloudinaryVars();
  if (missing.length > 0) return null;

  const creds = resolveCloudinaryCredentials();
  cloudinary.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret,
    secure: true,
  });

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "res.cloudinary.com"
  ) {
    return null;
  }

  const segments = parsed.pathname
    .split("/")
    .filter(Boolean)
    .map((s) => decodeURIComponent(s));

  // Expected: [cloudName, resourceType, deliveryType, (optional v123456), ...publicIdParts]
  if (segments.length < 4) return null;
  const [cloudName, resourceType, deliveryType, ...rest] = segments;

  if (cloudName !== creds.cloudName) return null;
  if (!["image", "raw", "video"].includes(resourceType)) return null;
  if (!["upload", "authenticated", "private"].includes(deliveryType)) {
    return null;
  }

  const idSegments =
    rest.length > 1 && /^v\d+$/.test(rest[0]) ? rest.slice(1) : rest;
  const fullPath = idSegments.join("/");
  if (!/^gcec\//i.test(fullPath)) return null;

  const lastDot = fullPath.lastIndexOf(".");
  const ext =
    lastDot > fullPath.lastIndexOf("/")
      ? fullPath.slice(lastDot + 1).toLowerCase()
      : "";
  const baseId = lastDot > fullPath.lastIndexOf("/")
    ? fullPath.slice(0, lastDot)
    : fullPath;

  const expiresAt = Math.floor(Date.now() / 1000) + 300;

  if (resourceType === "raw") {
    const primaryUrl = cloudinary.utils.private_download_url(fullPath, "", {
      resource_type: "raw",
      type: deliveryType,
      expires_at: expiresAt,
    });
    return { primaryUrl, fallbackUrl: rawUrl, ext };
  }

  const primaryUrl = cloudinary.utils.private_download_url(baseId, ext, {
    resource_type: resourceType,
    type: deliveryType,
    expires_at: expiresAt,
  });

  const rawFallback = cloudinary.utils.private_download_url(fullPath, "", {
    resource_type: "raw",
    type: deliveryType,
    expires_at: expiresAt,
  });

  return { primaryUrl, fallbackUrl: rawFallback, ext };
}

export { cloudinary };
