import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.API_KEY ?? process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.API_SECRET ?? process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const ROOT_FOLDER = "gcec";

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
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = resolveGcecFolder(subFolder);

  const paramsToSign = {
    folder,
    timestamp,
  };

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    process.env.API_SECRET ?? process.env.CLOUDINARY_API_SECRET ?? "",
  );

  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? "",
    apiKey: process.env.API_KEY ?? process.env.CLOUDINARY_API_KEY ?? "",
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
  options?: { subFolder?: string; publicId?: string; resourceType?: "auto" | "image" | "video" | "raw" },
) {
  const folder = resolveGcecFolder(options?.subFolder);
  return cloudinary.uploader.upload(file, {
    folder,
    public_id: options?.publicId,
    resource_type: options?.resourceType ?? "auto",
  });
}

export { cloudinary };
