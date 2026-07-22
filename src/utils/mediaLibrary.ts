import { readdir } from "node:fs/promises";
import path from "node:path";
import { cloudinary } from "../config/cloudinary.js";
import { isCloudinaryConfigured } from "./cloudinaryUpload.js";

export type MediaAsset = {
  url: string;
  publicId: string;
  createdAt?: string;
  width?: number;
  height?: number;
  source: "cloudinary" | "local";
};

export async function listMediaAssets(options?: {
  folder?: string;
  nextCursor?: string;
  maxResults?: number;
}): Promise<{ assets: MediaAsset[]; nextCursor: string | null }> {
  const maxResults = options?.maxResults ?? 10;

  if (isCloudinaryConfigured()) {
    const result = await cloudinary.api.resources({
      type: "upload",
      resource_type: "image",
      prefix: options?.folder || "komal",
      max_results: maxResults,
      next_cursor: options?.nextCursor || undefined,
    });

    const assets: MediaAsset[] = (result.resources || []).map(
      (item: {
        secure_url: string;
        public_id: string;
        created_at?: string;
        width?: number;
        height?: number;
      }) => ({
        url: item.secure_url,
        publicId: item.public_id,
        createdAt: item.created_at,
        width: item.width,
        height: item.height,
        source: "cloudinary" as const,
      })
    );

    return {
      assets,
      nextCursor: (result.next_cursor as string | undefined) || null,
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
