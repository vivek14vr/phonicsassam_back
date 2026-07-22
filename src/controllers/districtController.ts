import type { Request, Response } from "express";
import { z } from "zod";
import { District } from "../models/District.js";
import { Event } from "../models/Event.js";
import { slugify } from "../utils/slugify.js";
import { deleteImage, uploadImageBuffer } from "../utils/cloudinaryUpload.js";

const districtSchema = z.object({
  name: z.string().min(2),
  slug: z.string().optional(),
  description: z.string().optional(),
  isPublished: z.coerce.boolean().optional(),
});

export async function listDistricts(_req: Request, res: Response) {
  const districts = await District.find().sort({ name: 1 });
  return res.json({ districts });
}

export async function listPublishedDistricts(_req: Request, res: Response) {
  const districts = await District.find({ isPublished: true }).sort({ name: 1 });
  return res.json({ districts });
}

export async function getDistrictBySlug(req: Request, res: Response) {
  const district = await District.findOne({
    slug: req.params.slug,
    isPublished: true,
  });
  if (!district) {
    return res.status(404).json({ message: "Location not found" });
  }

  const events = await Event.find({
    district: district._id,
    isPublished: true,
  }).sort({ eventDate: -1, title: 1 });

  return res.json({ district, events });
}

export async function createDistrict(req: Request, res: Response) {
  const parsed = districtSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid location data", errors: parsed.error.flatten() });
  }

  const slug = slugify(parsed.data.slug || parsed.data.name);
  const existing = await District.findOne({ slug });
  if (existing) {
    return res.status(409).json({ message: "Location slug already exists" });
  }

  let coverImage = { url: "", publicId: "" };
  if (req.file) {
    coverImage = await uploadImageBuffer(
      req.file.buffer,
      "komal/districts",
      req.file.originalname
    );
  }

  const district = await District.create({
    ...parsed.data,
    slug,
    coverImage,
  });

  return res.status(201).json({ district });
}

export async function updateDistrict(req: Request, res: Response) {
  const parsed = districtSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid location data", errors: parsed.error.flatten() });
  }

  const district = await District.findById(req.params.id);
  if (!district) {
    return res.status(404).json({ message: "Location not found" });
  }

  if (parsed.data.name) district.name = parsed.data.name;
  if (parsed.data.description !== undefined) district.description = parsed.data.description;
  if (parsed.data.isPublished !== undefined) district.isPublished = parsed.data.isPublished;
  if (parsed.data.slug || parsed.data.name) {
    district.slug = slugify(parsed.data.slug || parsed.data.name || district.name);
  }

  if (req.file) {
    if (district.coverImage?.publicId) {
      await deleteImage(district.coverImage.publicId);
    }
    district.coverImage = await uploadImageBuffer(
      req.file.buffer,
      "komal/districts",
      req.file.originalname
    );
  }

  await district.save();
  return res.json({ district });
}

export async function deleteDistrict(req: Request, res: Response) {
  const district = await District.findById(req.params.id);
  if (!district) {
    return res.status(404).json({ message: "Location not found" });
  }

  if (district.coverImage?.publicId) {
    await deleteImage(district.coverImage.publicId);
  }

  const events = await Event.find({ district: district._id });
  for (const event of events) {
    for (const image of event.images) {
      await deleteImage(image.publicId);
    }
  }
  await Event.deleteMany({ district: district._id });
  await district.deleteOne();

  return res.json({ message: "Location deleted" });
}
