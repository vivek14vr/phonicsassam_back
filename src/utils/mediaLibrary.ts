import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { readdir } from "node:fs/promises";
import path from "node:path";
import {
  bucketName,
  getS3Client,
  isS3Configured,
  publicUrlForKey,
} from "./s3Storage.js";

export type MediaAsset = {
  url: string;
  publicId: string;
  createdAt?: string;
  width?: number;
  height?: number;
  source: "s3" | "local";
};

export async function listMediaAssets(options?: {
  folder?: string;
  nextCursor?: string;
  maxResults?: number;
}): Promise<{ assets: MediaAsset[]; nextCursor: string | null }> {
  const maxResults = options?.maxResults ?? 10;

  if (isS3Configured()) {
    const folder = (options?.folder || "komal").replace(/^\/+|\/+$/g, "");
    const result = await getS3Client().send(
      new ListObjectsV2Command({
        Bucket: bucketName(),
        Prefix: `${folder}/`,
        MaxKeys: maxResults,
        ContinuationToken: options?.nextCursor || undefined,
      })
    );

    const assets: MediaAsset[] = (result.Contents || [])
      .filter((item) => Boolean(item.Key))
      .map((item) => ({
        url: publicUrlForKey(item.Key!),
        publicId: item.Key!,
        createdAt: item.LastModified?.toISOString(),
        source: "s3" as const,
      }));

    return {
      assets,
      nextCursor: result.NextContinuationToken || null,
    };
  }

  // Local fallback: scan ./uploads with simple offset pagination via nextCursor index.
  const uploadRoot = path.join(process.cwd(), "uploads");
  const baseUrl =
    process.env.API_PUBLIC_URL ||
    `http://localhost:${process.env.PORT || 4000}`;

  async function walk(dir: string, relative = ""): Promise<MediaAsset[]> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }

    const out: MediaAsset[] = [];
    for (const entry of entries) {
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...(await walk(full, rel)));
      } else if (/\.(jpe?g|png|gif|webp|avif)$/i.test(entry.name)) {
        out.push({
          url: `${baseUrl}/uploads/${rel}`,
          publicId: rel,
          source: "local",
        });
      }
    }
    return out;
  }

  const all = await walk(uploadRoot);
  const start = options?.nextCursor ? Number(options.nextCursor) || 0 : 0;
  const slice = all.slice(start, start + maxResults);
  const nextIndex = start + maxResults;
  return {
    assets: slice,
    nextCursor: nextIndex < all.length ? String(nextIndex) : null,
  };
}
