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
    use_filename: true,
    unique_filename: true,
    resource_type: options?.resourceType ?? "auto",
  });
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
