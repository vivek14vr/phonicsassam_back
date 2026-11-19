import type { Request, Response } from "express";
import { z } from "zod";
import { City } from "../models/City.js";
import { School } from "../models/School.js";
import { Event } from "../models/Event.js";
import { slugify } from "../utils/slugify.js";
import { deleteImage } from "../utils/s3Storage.js";

const schoolSchema = z.object({
  cityId: z.string().min(1),
  name: z.string().min(2),
  slug: z.string().optional(),
  description: z.string().optional(),
  isPublished: z.coerce.boolean().optional(),
});

export async function listSchools(req: Request, res: Response) {
  const filter: Record<string, unknown> = { isSystemDefault: { $ne: true } };
  if (req.query.cityId) filter.city = String(req.query.cityId);
  const schools = await School.find(filter)
    .populate("city")
    .sort({ name: 1 });
  return res.json({ schools });
}

export async function listSchoolsByCity(req: Request, res: Response) {
  const city = await City.findById(req.params.cityId);
  if (!city) {
    return res.status(404).json({ message: "City not found" });
  }
  const schools = await School.find({
    city: city._id,
    isSystemDefault: { $ne: true },
  }).sort({ name: 1 });
  return res.json({ city, schools });
}

export async function createSchool(req: Request, res: Response) {
  const parsed = schoolSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid school data", errors: parsed.error.flatten() });
  }

  const city = await City.findById(parsed.data.cityId);
  if (!city) {
    return res.status(404).json({ message: "City not found" });
  }

  const slug = slugify(parsed.data.slug || parsed.data.name);
  const existing = await School.findOne({ city: city._id, slug });
  if (existing) {
    return res
      .status(409)
      .json({ message: "School slug already exists in this city" });
  }

  const school = await School.create({
    city: city._id,
    name: parsed.data.name,
    slug,
    description: parsed.data.description ?? "",
    isPublished: parsed.data.isPublished ?? true,
  });

  return res.status(201).json({ school });
}

export async function updateSchool(req: Request, res: Response) {
  const parsed = schoolSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid school data", errors: parsed.error.flatten() });
  }

  const school = await School.findById(req.params.id);
  if (!school) {
    return res.status(404).json({ message: "School not found" });
  }
  if (school.isSystemDefault) {
    return res
      .status(403)
      .json({ message: "Default location record cannot be edited" });
  }

  if (parsed.data.name) school.name = parsed.data.name;
  if (parsed.data.description !== undefined) {
    school.description = parsed.data.description;
  }
  if (parsed.data.isPublished !== undefined) {
    school.isPublished = parsed.data.isPublished;
  }
  if (parsed.data.slug || parsed.data.name) {
    school.slug = slugify(parsed.data.slug || parsed.data.name || school.name);
  }
  if (parsed.data.cityId) {
    const city = await City.findById(parsed.data.cityId);
    if (!city) {
      return res.status(404).json({ message: "City not found" });
    }
    school.city = city._id;
  }

  await school.save();

  if (parsed.data.name) {
    await Event.updateMany(
      { school: school._id },
      { schoolName: school.name }
    );
  }

  return res.json({ school });
}

export async function deleteSchool(req: Request, res: Response) {
  const school = await School.findById(req.params.id);
  if (!school) {
    return res.status(404).json({ message: "School not found" });
  }
  if (school.isSystemDefault) {
    return res
      .status(403)
      .json({ message: "Default location record cannot be deleted" });
  }

  const events = await Event.find({ school: school._id });
  for (const event of events) {
    for (const image of event.images) {
      await deleteImage(image.publicId);
    }
    await event.deleteOne();
  }

  await school.deleteOne();
  return res.json({ message: "School deleted" });
}
