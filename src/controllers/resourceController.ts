import type { Request, Response } from "express";
import mongoose from "mongoose";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { Resource } from "../models/Resource.js";
import {
  deleteImage,
  openStoredFile,
  uploadPdfBuffer,
} from "../utils/s3Storage.js";

const RESOURCE_FOLDER = "komal/resources";

const createSchema = z.object({
  title: z.string().trim().min(2, "Add a title").max(120),
  description: z.string().trim().max(600).optional(),
});

const updateSchema = z
  .object({
    title: z.string().trim().min(2, "Add a title").max(120).optional(),
    description: z.string().trim().max(600).optional(),
    isPublished: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "No changes supplied",
  });

function hasPdfSignature(buffer: Buffer) {
  return buffer.subarray(0, 1024).includes(Buffer.from("%PDF-"));
}

function safeOriginalName(name: string) {
  return (
    path
      .basename(name)
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim() || "resource.pdf"
  );
}

function routeId(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function validId(id: string) {
  return mongoose.isValidObjectId(id);
}

function publicResourceUrl(id: mongoose.Types.ObjectId) {
  const baseUrl = (
    process.env.API_PUBLIC_URL ||
    `http://localhost:${process.env.PORT || 4000}`
  ).replace(/\/$/, "");
  return `${baseUrl}/api/resources/public/${id.toString()}/download`;
}

export async function listPublicResources(_req: Request, res: Response) {
  const resources = await Resource.find({ isPublished: true })
    .select(
      "_id title description fileName fileSize mimeType isPublished createdAt updatedAt"
    )
    .sort({ createdAt: -1 })
    .lean();
  return res.json({ resources });
}

export async function listResources(_req: Request, res: Response) {
  const resources = await Resource.find().sort({ createdAt: -1 }).lean();
  return res.json({ resources });
}

export async function createResource(req: Request, res: Response) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: parsed.error.issues[0]?.message || "Invalid resource details",
    });
  }

  const file = req.file;
  if (!file) {
    return res.status(400).json({ message: "Choose a PDF file to upload" });
  }

  const fileName = safeOriginalName(file.originalname);
  if (
    path.extname(fileName).toLowerCase() !== ".pdf" ||
    !hasPdfSignature(file.buffer)
  ) {
    return res.status(400).json({ message: "Only valid PDF files are allowed" });
  }

  let uploaded: { url: string; publicId: string } | undefined;
  try {
    uploaded = await uploadPdfBuffer(file.buffer, RESOURCE_FOLDER, fileName);
    const resource = new Resource({
      title: parsed.data.title,
      description: parsed.data.description || "",
      url: "",
      publicId: uploaded.publicId,
      fileName,
      fileSize: file.size,
      mimeType: "application/pdf",
      isPublished: true,
    });
    resource.url = publicResourceUrl(resource._id);
    await resource.save();
    return res.status(201).json({ resource });
  } catch (error) {
    if (uploaded?.publicId) {
      await deleteImage(uploaded.publicId).catch(() => undefined);
    }
    return res.status(500).json({
      message:
        error instanceof Error ? error.message : "Failed to upload resource",
    });
  }
}

export async function updateResource(req: Request, res: Response) {
  const id = routeId(req.params.id);
  if (!validId(id)) {
    return res.status(404).json({ message: "Resource not found" });
  }

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: parsed.error.issues[0]?.message || "Invalid resource details",
    });
  }

  const resource = await Resource.findById(id);
  if (!resource) {
    return res.status(404).json({ message: "Resource not found" });
  }

  if (parsed.data.title !== undefined) resource.title = parsed.data.title;
  if (parsed.data.description !== undefined) {
    resource.description = parsed.data.description;
  }
  if (parsed.data.isPublished !== undefined) {
    resource.isPublished = parsed.data.isPublished;
  }

  await resource.save();
  return res.json({ resource });
}

export async function deleteResource(req: Request, res: Response) {
  const id = routeId(req.params.id);
  if (!validId(id)) {
    return res.status(404).json({ message: "Resource not found" });
  }

  const resource = await Resource.findById(id);
  if (!resource) {
    return res.status(404).json({ message: "Resource not found" });
  }

  if (!resource.publicId.startsWith(`${RESOURCE_FOLDER}/`)) {
    return res.status(409).json({ message: "Resource file ownership is invalid" });
  }

  await deleteImage(resource.publicId);
  await resource.deleteOne();
  return res.json({ message: "Resource deleted" });
}

export async function downloadResource(req: Request, res: Response) {
  const id = routeId(req.params.id);
  if (!validId(id)) {
    return res.status(404).json({ message: "Resource not found" });
  }

  const resource = await Resource.findOne({
    _id: id,
    isPublished: true,
  }).lean();
  if (!resource) {
    return res.status(404).json({ message: "Resource not found" });
  }

  try {
    const stored = await openStoredFile(resource.publicId);
    res.type(stored.contentType || resource.mimeType || "application/pdf");
    res.attachment(resource.fileName);
    if (stored.contentLength !== undefined) {
      res.setHeader("Content-Length", String(stored.contentLength));
    }
    await pipeline(stored.stream, res);
    return res;
  } catch (error) {
    const errorCode = (error as NodeJS.ErrnoException).code;
    const errorName = error instanceof Error ? error.name : "";
    if (
      errorCode === "ENOENT" ||
      errorName === "NoSuchKey" ||
      errorName === "NotFound"
    ) {
      return res.status(404).json({ message: "PDF file is not available" });
    }
    throw error;
  }
}
