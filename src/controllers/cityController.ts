import type { Request, Response } from "express";
import { z } from "zod";
import { City } from "../models/City.js";
import { School } from "../models/School.js";
import { Event } from "../models/Event.js";
import { slugify } from "../utils/slugify.js";
import { deleteImage, uploadImageBuffer } from "../utils/s3Storage.js";
import { ensureDefaultSchool } from "../utils/defaultSchool.js";

const citySchema = z.object({
  name: z.string().min(2),
  slug: z.string().optional(),
  state: z.string().min(2),
  description: z.string().optional(),
  isPublished: z.coerce.boolean().optional(),
});

export async function listCities(_req: Request, res: Response) {
  const cities = await City.find().sort({ name: 1 });
  return res.json({ cities });
}

export async function listPublishedCities(_req: Request, res: Response) {
  const cities = await City.find({ isPublished: true }).sort({ name: 1 });
  return res.json({ cities });
}

export async function getCityBySlug(req: Request, res: Response) {
  const city = await City.findOne({
    slug: req.params.slug,
    isPublished: true,
  });
  if (!city) {
    return res.status(404).json({ message: "City not found" });
  }

  const schools = await School.find({
    city: city._id,
    isPublished: true,
  }).sort({ name: 1 });

  return res.json({ city, schools });
}

export async function createCity(req: Request, res: Response) {
  const parsed = citySchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid city data", errors: parsed.error.flatten() });
  }

  const slug = slugify(parsed.data.slug || parsed.data.name);
  const existing = await City.findOne({ slug });
  if (existing) {
    return res.status(409).json({ message: "City slug already exists" });
  }

  let coverImage = { url: "", publicId: "" };
  if (req.file) {
    coverImage = await uploadImageBuffer(
      req.file.buffer,
      "komal/cities",
      req.file.originalname
    );
  }

  const city = await City.create({
    name: parsed.data.name,
    slug,
    state: parsed.data.state,
    description: parsed.data.description ?? "",
    isPublished: parsed.data.isPublished ?? true,
    coverImage,
  });

  try {
    const defaultSchool = await ensureDefaultSchool(city._id);
    if (!defaultSchool) {
      throw new Error("Could not create default location record");
    }
  } catch (error) {
    await city.deleteOne();
    if (coverImage.publicId) {
      await deleteImage(coverImage.publicId).catch(() => undefined);
    }
    throw error;
  }

  return res.status(201).json({ city });
}

export async function updateCity(req: Request, res: Response) {
  const parsed = citySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid city data", errors: parsed.error.flatten() });
  }

  const city = await City.findById(req.params.id);
  if (!city) {
    return res.status(404).json({ message: "City not found" });
  }

  if (parsed.data.name) city.name = parsed.data.name;
  if (parsed.data.state) city.state = parsed.data.state;
  if (parsed.data.description !== undefined) {
    city.description = parsed.data.description;
  }
  if (parsed.data.isPublished !== undefined) {
    city.isPublished = parsed.data.isPublished;
  }
  if (parsed.data.slug || parsed.data.name) {
    city.slug = slugify(parsed.data.slug || parsed.data.name || city.name);
  }

  if (req.file) {
    if (city.coverImage?.publicId) {
      await deleteImage(city.coverImage.publicId);
    }
    city.coverImage = await uploadImageBuffer(
      req.file.buffer,
      "komal/cities",
      req.file.originalname
    );
  }

  await city.save();

  if (parsed.data.name || parsed.data.state) {
    const schools = await School.find({ city: city._id }).select("_id");
    const schoolIds = schools.map((s) => s._id);
    await Event.updateMany(
      { school: { $in: schoolIds } },
      {
        ...(parsed.data.state ? { state: city.state } : {}),
        ...(parsed.data.name ? { cityName: city.name } : {}),
      }
    );
  }

  return res.json({ city });
}

export async function deleteCity(req: Request, res: Response) {
  const city = await City.findById(req.params.id);
  if (!city) {
    return res.status(404).json({ message: "City not found" });
  }

  const schools = await School.find({ city: city._id });
  const schoolIds = schools.map((s) => s._id);
  const events = await Event.find({ school: { $in: schoolIds } });

  for (const event of events) {
    for (const image of event.images) {
      await deleteImage(image.publicId);
    }
    await event.deleteOne();
  }

  await School.deleteMany({ city: city._id });

  if (city.coverImage?.publicId) {
    await deleteImage(city.coverImage.publicId);
  }
  await city.deleteOne();

  return res.json({ message: "City deleted" });
}
