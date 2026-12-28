import crypto from "crypto";
import { v2 as cloudinary } from "cloudinary";

const ROOT_FOLDER = "gcec";

/** Normalizes an applicant/institute/staff identifier for safe Cloudinary folder paths. */
export function sanitizeFolderId(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "user"
  );
}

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
    type?: "upload" | "authenticated" | "private";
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
    type: options?.type ?? "upload",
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
  const deliveryType: "upload" | "authenticated" =
    params.scope === "student" ? "authenticated" : "upload";
  const assetPrefix =
    params.slot === "institute_section_image"
      ? `section-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      : params.slot === "student_photo"
        ? `student_photo-${crypto.randomBytes(8).toString("hex")}`
        : params.slot;

  const original = await uploadToGcecCloudinary(params.originalDataUri, {
    subFolder,
    publicId: `${assetPrefix}-original`,
    resourceType: "image",
    type: deliveryType,
    overwrite: true,
    useFilename: false,
    uniqueFilename: false,
  });

  const processed = await uploadToGcecCloudinary(params.processedDataUri, {
    subFolder,
    publicId: `${assetPrefix}-processed`,
    resourceType: "image",
    type: deliveryType,
    overwrite: true,
    useFilename: false,
    uniqueFilename: false,
  });

  const webp = await uploadToGcecCloudinary(params.processedDataUri, {
    subFolder,
    publicId: `${assetPrefix}-webp`,
    resourceType: "image",
    type: deliveryType,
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
    type: deliveryType,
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
    return { primaryUrl, ext };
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

const IMAGE_SET_SUFFIX_RE = /-(original|processed|webp|thumbnail)$/i;

/**
 * Converts a stored Cloudinary student asset URL into our authenticated proxy URL.
 * Non-student or non-Cloudinary URLs are returned unchanged.
 */
export function toProxiedStudentAssetUrl(
  url: string | null | undefined,
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https:\/\/res\.cloudinary\.com\/.+\/gcec\/student\//i.test(trimmed)) {
    return `/api/a2a/document?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

/**
 * Extracts a `gcec/...` Cloudinary `image` public_id and delivery type from a
 * stored URL, validating that it belongs to our configured cloud and `gcec/` folder.
 */
export function extractGcecCloudinaryImageAsset(rawUrl: string): {
  publicId: string;
  deliveryType: "upload" | "authenticated" | "private";
} | null {
  const missing = getMissingCloudinaryVars();
  if (missing.length > 0) return null;

  const creds = resolveCloudinaryCredentials();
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
  if (resourceType !== "image") return null;
  if (
    deliveryType !== "upload" &&
    deliveryType !== "authenticated" &&
    deliveryType !== "private"
  ) {
    return null;
  }

  const idSegments =
    rest.length > 1 && /^v\d+$/.test(rest[0]) ? rest.slice(1) : rest;
  const fullPath = idSegments.join("/");
  if (!/^gcec\//i.test(fullPath)) return null;

  const lastDot = fullPath.lastIndexOf(".");
  const lastSlash = fullPath.lastIndexOf("/");
  const publicId = lastDot > lastSlash ? fullPath.slice(0, lastDot) : fullPath;
  if (!publicId) return null;
  return { publicId, deliveryType };
}

/**
 * Extracts a `gcec/...` Cloudinary `image` public_id from a stored URL,
 * validating that it belongs to our configured cloud and `gcec/` folder.
 */
export function extractGcecCloudinaryImagePublicId(
  rawUrl: string,
): string | null {
  return extractGcecCloudinaryImageAsset(rawUrl)?.publicId ?? null;
}

/**
 * Expands any copy in our 4-copy image pipeline (`-original`, `-processed`,
 * `-webp`, `-thumbnail`) to all 4 public_ids. Legacy single uploads return
 * just `[publicId]`.
 */
export function expandImageSetPublicIds(publicId: string): string[] {
  if (!IMAGE_SET_SUFFIX_RE.test(publicId)) {
    return [publicId];
  }
  const base = publicId.replace(IMAGE_SET_SUFFIX_RE, "");
  return [
    `${base}-original`,
    `${base}-processed`,
    `${base}-webp`,
    `${base}-thumbnail`,
  ];
}

/**
 * Deletes an image and all 4 pipeline copies (`-original`, `-processed`,
 * `-webp`, `-thumbnail`) from Cloudinary with CDN invalidation.
 */
export async function deleteProcessedImageSetByUrl(
  rawUrl: string,
  allowedPrefixes?: string[],
): Promise<{ deleted: string[]; skipped: boolean }> {
  const asset = extractGcecCloudinaryImageAsset(rawUrl);
  if (!asset) {
    return { deleted: [], skipped: true };
  }
  const { publicId, deliveryType } = asset;

  if (allowedPrefixes && allowedPrefixes.length > 0) {
    const lowerId = publicId.toLowerCase();
    const isAllowed = allowedPrefixes.some((prefix) =>
      lowerId.startsWith(prefix.toLowerCase()),
    );
    if (!isAllowed) {
      return { deleted: [], skipped: true };
    }
  }

  const creds = resolveCloudinaryCredentials();
  cloudinary.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret,
    secure: true,
  });

  const publicIds = expandImageSetPublicIds(publicId);
  const results = await Promise.allSettled(
    publicIds.map((pid) =>
      cloudinary.uploader.destroy(pid, {
        resource_type: "image",
        type: deliveryType,
        invalidate: true,
      }),
    ),
  );

  const deleted: string[] = [];
  results.forEach((res, idx) => {
    if (res.status === "fulfilled") {
      deleted.push(publicIds[idx]);
    } else {
      console.error(
        `Cloudinary destroy failed for ${publicIds[idx]}:`,
        res.reason,
      );
    }
  });

  return { deleted, skipped: false };
}

/**
 * Best-effort deduplicated batch deletion of Cloudinary image sets.
 */
export async function deleteProcessedImageSetsByUrls(
  urls: (string | null | undefined)[],
  allowedPrefixes?: string[],
): Promise<{ deleted: string[] }> {
  const uniqueUrls = Array.from(
    new Set(
      urls
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean),
    ),
  );
  if (uniqueUrls.length === 0) {
    return { deleted: [] };
  }

  const deleted: string[] = [];
  for (const url of uniqueUrls) {
    try {
      const res = await deleteProcessedImageSetByUrl(url, allowedPrefixes);
      deleted.push(...res.deleted);
    } catch (err) {
      console.error(`Cloudinary image set deletion failed for ${url}:`, err);
    }
  }

  return { deleted };
}

export { cloudinary };
