import type { Request, Response } from "express";
import { z } from "zod";
import { CommonGalleryImage } from "../models/CommonGalleryImage.js";
import { deleteImage, uploadImageBuffer } from "../utils/cloudinaryUpload.js";

const FOLDER = "komal/common-gallery";

const updateSchema = z.object({
  alt: z.string().optional(),
  sortOrder: z.coerce.number().int().optional(),
  isPublished: z.coerce.boolean().optional(),
});

type LibraryImageInput = {
  url: string;
  publicId: string;
  alt?: string;
};

function parseLibraryImages(value: unknown): LibraryImageInput[] {
  let parsed: unknown = value;
  if (typeof value === "string" && value.trim()) {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  const images: LibraryImageInput[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const url = String(record.url || "").trim();
    const publicId = String(record.publicId || "").trim();
    if (!url || !publicId) continue;
    images.push({
      url,
      publicId,
      alt: String(record.alt || "").trim(),
    });
  }
  return images;
}

async function deleteOwnedCommonGalleryAsset(publicId: string) {
  if (!publicId.includes(FOLDER)) return;
  await deleteImage(publicId);
}

export async function listPublicCommonGallery(_req: Request, res: Response) {
  const images = await CommonGalleryImage.find({ isPublished: true })
    .sort({ sortOrder: 1, createdAt: -1 })
    .lean();
  return res.json({ images });
}

export async function listRandomCommonGallery(req: Request, res: Response) {
  const limitRaw = Number(req.query.limit);
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(Math.floor(limitRaw), 24)
      : 9;

  const images = await CommonGalleryImage.aggregate([
    { $match: { isPublished: true } },
    { $sample: { size: limit } },
  ]);

  return res.json({ images });
}

export async function listCommonGallery(_req: Request, res: Response) {
  const images = await CommonGalleryImage.find()
    .sort({ sortOrder: 1, createdAt: -1 })
    .lean();
  return res.json({ images });
}

export async function createCommonGalleryImages(req: Request, res: Response) {
  const files = (req.files as Express.Multer.File[] | undefined) || [];
  const libraryImages = parseLibraryImages(req.body.libraryImages);

  if (!files.length && !libraryImages.length) {
    return res.status(400).json({ message: "At least one image is required" });
  }

  try {
    const highest = await CommonGalleryImage.findOne()
      .sort({ sortOrder: -1 })
      .select("sortOrder")
      .lean();
    let nextOrder = (highest?.sortOrder ?? 0) + 1;

    const created = [];
    const seen = new Set<string>();

    for (const item of libraryImages) {
      if (seen.has(item.publicId)) continue;
      seen.add(item.publicId);

      const existing = await CommonGalleryImage.findOne({
        publicId: item.publicId,
      }).lean();
      if (existing) continue;

      const doc = await CommonGalleryImage.create({
        url: item.url,
        publicId: item.publicId,
        alt: item.alt || "",
        sortOrder: nextOrder++,
        isPublished: true,
      });
      created.push(doc);
    }

    for (const file of files) {
      const uploaded = await uploadImageBuffer(
        file.buffer,
        FOLDER,
        file.originalname
      );
      if (seen.has(uploaded.publicId)) continue;
      seen.add(uploaded.publicId);

      const existing = await CommonGalleryImage.findOne({
        publicId: uploaded.publicId,
      }).lean();
      if (existing) continue;

      const doc = await CommonGalleryImage.create({
        url: uploaded.url,
        publicId: uploaded.publicId,
        alt: "",
        sortOrder: nextOrder++,
        isPublished: true,
      });
      created.push(doc);
    }

    if (!created.length) {
      return res.status(400).json({
        message: "Those images are already in the common gallery",
      });
    }

    return res.status(201).json({ images: created });
  } catch (error) {
    return res.status(500).json({
      message:
        error instanceof Error ? error.message : "Failed to upload images",
    });
  }
}

export async function updateCommonGalleryImage(req: Request, res: Response) {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message });
  }

  const image = await CommonGalleryImage.findById(req.params.id);
  if (!image) {
    return res.status(404).json({ message: "Image not found" });
  }

  if (parsed.data.alt !== undefined) image.alt = parsed.data.alt;
  if (parsed.data.sortOrder !== undefined) image.sortOrder = parsed.data.sortOrder;
  if (parsed.data.isPublished !== undefined) {
    image.isPublished = parsed.data.isPublished;
  }

  await image.save();
  return res.json({ image });
}

export async function deleteCommonGalleryImage(req: Request, res: Response) {
  const image = await CommonGalleryImage.findById(req.params.id);
  if (!image) {
    return res.status(404).json({ message: "Image not found" });
  }

  try {
    await deleteOwnedCommonGalleryAsset(image.publicId);
  } catch (error) {
    console.error("Failed to delete common gallery image asset:", error);
  }

  await image.deleteOne();
  return res.json({ message: "Image deleted" });
}
