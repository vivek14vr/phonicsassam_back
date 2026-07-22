import type { Request, Response } from "express";
import { uploadImageBuffer } from "../utils/cloudinaryUpload.js";
import { listMediaAssets } from "../utils/mediaLibrary.js";

export async function listMedia(req: Request, res: Response) {
  try {
    const folder = typeof req.query.folder === "string" ? req.query.folder : "komal";
    const nextCursor =
      typeof req.query.nextCursor === "string" ? req.query.nextCursor : undefined;
    const limitRaw = Number(req.query.limit);
    const maxResults =
      Number.isFinite(limitRaw) && limitRaw > 0
        ? Math.min(Math.floor(limitRaw), 50)
        : 10;
    const data = await listMediaAssets({ folder, nextCursor, maxResults });
    return res.json(data);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      message:
        error instanceof Error ? error.message : "Failed to load media library",
    });
  }
}

export async function uploadMedia(req: Request, res: Response) {
  if (!req.file) {
    return res.status(400).json({ message: "Image file is required" });
  }

  try {
    const uploaded = await uploadImageBuffer(
      req.file.buffer,
      "komal/homepage",
      req.file.originalname
    );
    return res.status(201).json({
      asset: {
        url: uploaded.url,
        publicId: uploaded.publicId,
        source: "upload",
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: error instanceof Error ? error.message : "Upload failed",
    });
  }
}
