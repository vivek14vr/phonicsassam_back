import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

function region() {
  return (process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "").trim();
}

function bucketName() {
  return (process.env.S3_BUCKET_NAME || "").trim();
}

export function isS3Configured() {
  return Boolean(region() && bucketName());
}

let client: S3Client | undefined;

export function getS3Client() {
  if (!client) {
    client = new S3Client({ region: region() });
  }
  return client;
}

function extensionFromName(originalName?: string) {
  const ext = originalName ? path.extname(originalName).toLowerCase() : "";
  if (/^\.[a-z0-9]{1,5}$/.test(ext)) return ext;
  return ".jpg";
}

function contentTypeFromName(originalName?: string) {
  const types: Record<string, string> = {
    ".avif": "image/avif",
    ".gif": "image/gif",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  };
  return types[extensionFromName(originalName)] || "application/octet-stream";
}

function publicUrlForKey(key: string) {
  const baseUrl = (
    process.env.API_PUBLIC_URL ||
    `http://localhost:${process.env.PORT || 4000}`
  ).replace(/\/$/, "");
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return `${baseUrl}/uploads/${encodedKey}`;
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

  const publicId = `${folder}/${filename}`;
  return { url: publicUrlForKey(publicId), publicId };
}

export async function uploadImageBuffer(
  buffer: Buffer,
  folder = "komal",
  originalName?: string
): Promise<{ url: string; publicId: string }> {
  if (!isS3Configured()) {
    return uploadLocally(buffer, folder, originalName);
  }

  const key = `${folder}/${randomUUID()}${extensionFromName(originalName)}`;
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucketName(),
      Key: key,
      Body: buffer,
      ContentType: contentTypeFromName(originalName),
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return { url: publicUrlForKey(key), publicId: key };
}

export async function deleteImage(publicId: string) {
  if (!publicId) return;

  if (isS3Configured()) {
    await getS3Client().send(
      new DeleteObjectCommand({ Bucket: bucketName(), Key: publicId })
    );
    return;
  }

  const filepath = path.join(process.cwd(), "uploads", publicId);
  try {
    await unlink(filepath);
  } catch {
    // Ignore already-missing local files.
  }
}

export async function serveStoredImage(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!isS3Configured()) {
    next();
    return;
  }

  const key = decodeURIComponent(req.path).replace(/^\/+/, "");
  if (!key) {
    res.status(404).end();
    return;
  }

  try {
    const object = await getS3Client().send(
      new GetObjectCommand({ Bucket: bucketName(), Key: key })
    );
    if (!object.Body) {
      res.status(404).end();
      return;
    }

    if (object.ContentType) res.type(object.ContentType);
    if (object.CacheControl) res.setHeader("Cache-Control", object.CacheControl);
    if (object.ETag) res.setHeader("ETag", object.ETag);
    const bytes = await object.Body.transformToByteArray();
    res.send(Buffer.from(bytes));
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "NoSuchKey" || name === "NotFound") {
      res.status(404).end();
      return;
    }
    next(error);
  }
}

export { bucketName, publicUrlForKey };
