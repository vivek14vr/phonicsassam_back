import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { NextFunction, Request, Response } from "express";
import { createReadStream } from "node:fs";
import { randomUUID } from "node:crypto";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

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
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".webp": "image/webp",
  };
  return types[extensionFromName(originalName)] || "application/octet-stream";
}

const PROTECTED_RESOURCE_PREFIX = "komal/resources/";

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

export async function uploadPdfBuffer(
  buffer: Buffer,
  folder = "komal/resources",
  originalName = "resource.pdf"
): Promise<{ url: string; publicId: string }> {
  if (!isS3Configured()) {
    return uploadLocally(buffer, folder, originalName);
  }

  const key = `${folder}/${randomUUID()}.pdf`;
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucketName(),
      Key: key,
      Body: buffer,
      ContentType: "application/pdf",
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

function readableFromBody(body: unknown) {
  if (body instanceof Readable) return body;
  if (body && typeof (body as { pipe?: unknown }).pipe === "function") {
    return body as Readable;
  }
  return Readable.from(body as AsyncIterable<Uint8Array>);
}

export async function openStoredFile(publicId: string): Promise<{
  stream: Readable;
  contentType?: string;
  contentLength?: number;
}> {
  if (isS3Configured()) {
    const object = await getS3Client().send(
      new GetObjectCommand({ Bucket: bucketName(), Key: publicId })
    );
    if (!object.Body) {
      throw new Error("Stored file is empty");
    }
    return {
      stream: readableFromBody(object.Body),
      contentType: object.ContentType,
      contentLength: object.ContentLength,
    };
  }

  const uploadRoot = path.resolve(process.cwd(), "uploads");
  const filepath = path.resolve(uploadRoot, publicId);
  if (!filepath.startsWith(`${uploadRoot}${path.sep}`)) {
    throw new Error("Invalid stored file path");
  }
  const fileStats = await stat(filepath);
  return {
    stream: createReadStream(filepath),
    contentType: contentTypeFromName(publicId),
    contentLength: fileStats.size,
  };
}

export async function serveStoredImage(
  req: Request,
  res: Response,
  next: NextFunction
) {
  let key: string;
  try {
    key = decodeURIComponent(req.path).replace(/^\/+/, "");
  } catch {
    res.status(404).end();
    return;
  }

  if (!key) {
    res.status(404).end();
    return;
  }

  // Resource PDFs must go through /api/resources/public/:id/download so that
  // the isPublished flag is enforced. Do not expose them through the generic
  // public asset route, in either S3 or local-storage mode.
  if (key.startsWith(PROTECTED_RESOURCE_PREFIX)) {
    res.status(404).end();
    return;
  }

  if (!isS3Configured()) {
    next();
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
    if (object.ContentLength !== undefined) {
      res.setHeader("Content-Length", String(object.ContentLength));
    }
    await pipeline(readableFromBody(object.Body), res);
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
