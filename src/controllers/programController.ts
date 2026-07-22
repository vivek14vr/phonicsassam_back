import type { Request, Response } from "express";
import { z } from "zod";
import { Program } from "../models/Program.js";
import { slugify } from "../utils/slugify.js";
import { deleteImage, uploadImageBuffer } from "../utils/cloudinaryUpload.js";

const programSchema = z.object({
  title: z.string().min(2),
  slug: z.string().optional(),
  badge: z.string().optional(),
  description: z.string().optional(),
  price: z.string().optional(),
  compareAtPrice: z.string().optional(),
  dateLabel: z.string().optional(),
  scheduleLabel: z.string().optional(),
  venue: z.string().optional(),
  ctaLabel: z.string().optional(),
  ctaHref: z.string().optional(),
  highlights: z.union([z.array(z.string()), z.string()]).optional(),
  sortOrder: z.coerce.number().optional(),
  isPublished: z.coerce.boolean().optional(),
});

function parseHighlights(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).map((item) => item.trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function pricingFields(data: z.infer<typeof programSchema>) {
  return {
    badge: data.badge ?? "",
    description: data.description ?? "",
    price: data.price ?? "",
    compareAtPrice: data.compareAtPrice ?? "",
    dateLabel: data.dateLabel ?? "",
    scheduleLabel: data.scheduleLabel ?? "",
    venue: data.venue ?? "",
    ctaLabel: data.ctaLabel?.trim() || "Know More",
    ctaHref: data.ctaHref ?? "",
  };
}

export async function listPrograms(_req: Request, res: Response) {
  const programs = await Program.find().sort({ sortOrder: 1, createdAt: -1 });
  return res.json({ programs });
}

export async function listPublishedPrograms(_req: Request, res: Response) {
  const programs = await Program.find({ isPublished: true }).sort({
    sortOrder: 1,
    createdAt: -1,
  });
  return res.json({ programs });
}

export async function getProgramBySlug(req: Request, res: Response) {
  const program = await Program.findOne({
    slug: req.params.slug,
    isPublished: true,
  });
  if (!program) {
    return res.status(404).json({ message: "Workshop not found" });
  }
  return res.json({ program });
}

export async function createProgram(req: Request, res: Response) {
  const parsed = programSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid pricing card data", errors: parsed.error.flatten() });
  }

  const slug = slugify(parsed.data.slug || parsed.data.title);
  const existing = await Program.findOne({ slug });
  if (existing) {
    return res.status(409).json({ message: "Workshop slug already exists" });
  }

  let coverImage = { url: "", publicId: "" };
  if (req.file) {
    coverImage = await uploadImageBuffer(
      req.file.buffer,
      "komal/programs",
      req.file.originalname
    );
  }

  const program = await Program.create({
    title: parsed.data.title,
    slug,
    ...pricingFields(parsed.data),
    highlights: parseHighlights(parsed.data.highlights ?? req.body.highlights),
    sortOrder: parsed.data.sortOrder ?? 0,
    isPublished: parsed.data.isPublished ?? true,
    coverImage,
  });

  return res.status(201).json({ program });
}

export async function updateProgram(req: Request, res: Response) {
  const parsed = programSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid pricing card data", errors: parsed.error.flatten() });
  }

  const program = await Program.findById(req.params.id);
  if (!program) {
    return res.status(404).json({ message: "Workshop not found" });
  }

  const data = parsed.data;
  if (data.title) program.title = data.title;
  if (data.badge !== undefined) program.badge = data.badge;
  if (data.description !== undefined) program.description = data.description;
  if (data.price !== undefined) program.price = data.price;
  if (data.compareAtPrice !== undefined) {
    program.compareAtPrice = data.compareAtPrice;
  }
  if (data.dateLabel !== undefined) program.dateLabel = data.dateLabel;
  if (data.scheduleLabel !== undefined) program.scheduleLabel = data.scheduleLabel;
  if (data.venue !== undefined) program.venue = data.venue;
  if (data.ctaLabel !== undefined) {
    program.ctaLabel = data.ctaLabel.trim() || "Know More";
  }
  if (data.ctaHref !== undefined) program.ctaHref = data.ctaHref;
  if (data.highlights !== undefined || req.body.highlights !== undefined) {
    program.highlights = parseHighlights(
      data.highlights ?? req.body.highlights
    );
  }
  if (data.sortOrder !== undefined) program.sortOrder = data.sortOrder;
  if (data.isPublished !== undefined) program.isPublished = data.isPublished;
  if (data.slug || data.title) {
    program.slug = slugify(data.slug || data.title || program.title);
  }

  if (req.file) {
    if (program.coverImage?.publicId) {
      await deleteImage(program.coverImage.publicId);
    }
    program.coverImage = await uploadImageBuffer(
      req.file.buffer,
      "komal/programs",
      req.file.originalname
    );
  }

  await program.save();
  return res.json({ program });
}

export async function deleteProgram(req: Request, res: Response) {
  const program = await Program.findById(req.params.id);
  if (!program) {
    return res.status(404).json({ message: "Workshop not found" });
  }
  if (program.coverImage?.publicId) {
    await deleteImage(program.coverImage.publicId);
  }
  await program.deleteOne();
  return res.json({ message: "Workshop deleted" });
}
