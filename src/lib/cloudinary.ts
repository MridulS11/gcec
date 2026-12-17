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

export { cloudinary };
