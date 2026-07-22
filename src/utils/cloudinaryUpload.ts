import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { cloudinary } from "../config/cloudinary.js";

export function isCloudinaryConfigured() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();

  if (!cloudName || !apiKey || !apiSecret) return false;

  const placeholders = [
    "your_cloud_name",
    "your_api_key",
    "your_api_secret",
    "root",
  ];
  return ![cloudName, apiKey, apiSecret].some((value) =>
    placeholders.includes(value.toLowerCase())
  );
}

function extensionFromName(originalName?: string) {
  const ext = originalName ? path.extname(originalName).toLowerCase() : "";
  if (ext && ext.length <= 5) return ext;
  return ".jpg";
}

async function uploadLocally(
  buffer: Buffer,
  folder: string,
  originalName?: string
): Promise<{ url: string; publicId: string }> {
  const uploadRoot = path.join(process.cwd(), "uploads");
  const targetDir = path.join(uploadRoot, folder);
  await mkdir(targetDir, { recursive: true });

  const filename = `${randomUUID()}${extensionFromName(originalName)}`;
  const filepath = path.join(targetDir, filename);
  await writeFile(filepath, buffer);

  const baseUrl =
    process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 4000}`;
  const publicId = `${folder}/${filename}`;
  const url = `${baseUrl}/uploads/${publicId}`;

  return { url, publicId };
}

export async function uploadImageBuffer(
  buffer: Buffer,
  folder = "komal",
  originalName?: string
): Promise<{ url: string; publicId: string }> {
  if (!isCloudinaryConfigured()) {
    return uploadLocally(buffer, folder, originalName);
  }

  try {
    return await new Promise<{ url: string; publicId: string }>(
      (resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder, resource_type: "image" },
          (error, result) => {
            if (error || !result) {
              reject(error ?? new Error("Cloudinary upload failed"));
              return;
            }
            resolve({ url: result.secure_url, publicId: result.public_id });
          }
        );

        Readable.from(buffer).pipe(stream);
      }
    );
  } catch (error) {
    console.warn(
      "Cloudinary upload failed, falling back to local storage:",
      error instanceof Error ? error.message : error
    );
    return uploadLocally(buffer, folder, originalName);
  }
}

export async function deleteImage(publicId: string) {
  if (!publicId) return;

  if (!isCloudinaryConfigured()) {
    const { unlink } = await import("node:fs/promises");
    const filepath = path.join(process.cwd(), "uploads", publicId);
    try {
      await unlink(filepath);
    } catch {
      // ignore missing local files
    }
    return;
  }

  await cloudinary.uploader.destroy(publicId);
}
