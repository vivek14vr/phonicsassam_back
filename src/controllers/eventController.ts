import type { Request, Response } from "express";
import { z } from "zod";
import { School } from "../models/School.js";
import { Event } from "../models/Event.js";
import { uniqueSlug } from "../utils/slugify.js";
import { deleteImage, uploadImageBuffer } from "../utils/s3Storage.js";
import { ensureDefaultSchool } from "../utils/defaultSchool.js";

const eventSchema = z.object({
  title: z.string().min(2),
  slug: z.string().optional(),
  content: z.string().optional(),
  cityId: z.string().min(1).optional(),
  schoolId: z.string().min(1).optional(),
  eventDate: z.string().optional(),
  youtubeUrl: z.string().optional(),
  youtubeUrls: z.union([z.array(z.string()), z.string()]).optional(),
  bannerIndex: z.coerce.number().int().min(0).optional(),
  bannerPublicId: z.string().optional(),
  removeImagePublicIds: z.union([z.array(z.string()), z.string()]).optional(),
  isPublished: z.coerce.boolean().optional(),
});

function parseStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).map((item) => item.trim()).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.map(String).map((item) => item.trim()).filter(Boolean);
      }
    } catch {
      // fall through
    }
    return value
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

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

/** Event-owned uploads live under komal/events — don't wipe shared media library assets. */
async function deleteEventOwnedImage(publicId: string) {
  if (!publicId.includes("komal/events")) return;
  await deleteImage(publicId);
}

function parseYoutubeUrls(body: {
  youtubeUrl?: string;
  youtubeUrls?: string | string[];
}): string[] {
  const collected: string[] = [];

  if (typeof body.youtubeUrl === "string" && body.youtubeUrl.trim()) {
    collected.push(body.youtubeUrl.trim());
  }

  if (Array.isArray(body.youtubeUrls)) {
    collected.push(...body.youtubeUrls.map(String));
  } else if (typeof body.youtubeUrls === "string" && body.youtubeUrls.trim()) {
    try {
      const parsed = JSON.parse(body.youtubeUrls);
      if (Array.isArray(parsed)) {
        collected.push(...parsed.map(String));
      } else {
        collected.push(body.youtubeUrls);
      }
    } catch {
      collected.push(
        ...body.youtubeUrls
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean)
      );
    }
  }

  const unique: string[] = [];
  for (const url of collected) {
    const trimmed = url.trim();
    if (trimmed && !unique.includes(trimmed)) unique.push(trimmed);
  }
  return unique;
}

function buildFilter(query: Request["query"]) {
  const filter: Record<string, unknown> = {};
  if (query.state) filter.state = String(query.state);
  if (query.city) filter.cityName = String(query.city);
  if (query.school) filter.schoolName = String(query.school);
  if (query.year) {
    const year = Number(query.year);
    if (!Number.isNaN(year)) {
      filter.eventDate = {
        $gte: new Date(`${year}-01-01T00:00:00.000Z`),
        $lte: new Date(`${year}-12-31T23:59:59.999Z`),
      };
    }
  }
  return filter;
}

export async function listEvents(req: Request, res: Response) {
  const events = await Event.find(buildFilter(req.query))
    .populate({
      path: "school",
      populate: { path: "city" },
    })
    .sort({ eventDate: -1, updatedAt: -1 });
  return res.json({ events });
}

export async function listPublishedEvents(req: Request, res: Response) {
  const events = await Event.find({
    isPublished: true,
    ...buildFilter(req.query),
  })
    .populate({
      path: "school",
      populate: { path: "city" },
    })
    .sort({ eventDate: -1, updatedAt: -1 });
  return res.json({ events });
}

export async function listGalleryMeta(_req: Request, res: Response) {
  const events = await Event.find({ isPublished: true })
    .select("state cityName schoolName eventDate")
    .lean();

  const states = [...new Set(events.map((e) => e.state).filter(Boolean))].sort();
  const cities = [
    ...new Set(events.map((e) => e.cityName).filter(Boolean)),
  ].sort();
  const schools = [
    ...new Set(events.map((e) => e.schoolName).filter(Boolean)),
  ].sort();
  const years = [
    ...new Set(
      events
        .map((e) => (e.eventDate ? new Date(e.eventDate).getFullYear() : null))
        .filter((y): y is number => y !== null && !Number.isNaN(y))
        .map(String)
    ),
  ].sort((a, b) => Number(b) - Number(a));

  const placePairs = [
    ...new Map(
      events.map((e) => [
        `${e.state}||${e.cityName}`,
        { state: e.state, city: e.cityName },
      ])
    ).values(),
  ].sort((a, b) =>
    a.state === b.state
      ? a.city.localeCompare(b.city)
      : a.state.localeCompare(b.state)
  );

  return res.json({ states, cities, schools, years, placePairs });
}

export async function listGalleryPlaces(_req: Request, res: Response) {
  const places = await Event.aggregate([
    { $match: { isPublished: true } },
    {
      $group: {
        _id: { state: "$state", city: "$cityName" },
        eventCount: { $sum: 1 },
        latestDate: { $max: "$eventDate" },
        coverImage: { $first: { $arrayElemAt: ["$images", 0] } },
      },
    },
    {
      $project: {
        _id: 0,
        state: "$_id.state",
        city: "$_id.city",
        eventCount: 1,
        latestDate: 1,
        coverImage: 1,
      },
    },
    { $sort: { state: 1, city: 1 } },
  ]);

  return res.json({ places });
}

export async function getEventById(req: Request, res: Response) {
  const event = await Event.findById(req.params.id).populate({
    path: "school",
    populate: { path: "city" },
  });
  if (!event) {
    return res.status(404).json({ message: "Past event not found" });
  }
  return res.json({ event });
}

export async function getEventBySlug(req: Request, res: Response) {
  const event = await Event.findOne({
    slug: req.params.slug,
    isPublished: true,
  }).populate({
    path: "school",
    populate: { path: "city" },
  });

  if (!event) {
    return res.status(404).json({ message: "Past event not found" });
  }

  return res.json({ event });
}

export async function createEvent(req: Request, res: Response) {
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid event data", errors: parsed.error.flatten() });
  }

  if (!parsed.data.cityId && !parsed.data.schoolId) {
    return res.status(400).json({ message: "City is required" });
  }

  const school = parsed.data.cityId
    ? await ensureDefaultSchool(parsed.data.cityId)
    : await School.findById(parsed.data.schoolId);
  if (!school) {
    return res.status(404).json({
      message: parsed.data.cityId ? "City not found" : "School not found",
    });
  }
  await school.populate("city");

  const city = school.city as unknown as {
    name: string;
    state: string;
  };
  if (!city?.name || !city?.state) {
    return res.status(400).json({ message: "School city is missing" });
  }

  const slug = await uniqueSlug(parsed.data.slug || parsed.data.title, async (value) =>
    Boolean(await Event.findOne({ slug: value }).select("_id").lean())
  );

  const images = [];
  const seen = new Set<string>();

  for (const item of parseLibraryImages(req.body.libraryImages)) {
    if (seen.has(item.publicId)) continue;
    seen.add(item.publicId);
    images.push({
      url: item.url,
      publicId: item.publicId,
      alt: item.alt || parsed.data.title,
      isBanner: false,
    });
  }

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  for (const file of files) {
    const uploaded = await uploadImageBuffer(
      file.buffer,
      "komal/events",
      file.originalname
    );
    if (seen.has(uploaded.publicId)) continue;
    seen.add(uploaded.publicId);
    images.push({ ...uploaded, alt: parsed.data.title, isBanner: false });
  }

  if (images.length > 0) {
    const bannerIndex = Math.min(
      parsed.data.bannerIndex ?? 0,
      images.length - 1
    );
    images.forEach((image, index) => {
      image.isBanner = index === bannerIndex;
    });
  }

  const event = await Event.create({
    title: parsed.data.title,
    slug,
    content: parsed.data.content ?? "",
    school: school._id,
    state: city.state,
    cityName: city.name,
    schoolName: school.name,
    eventDate: parsed.data.eventDate ? new Date(parsed.data.eventDate) : null,
    youtubeUrls: parseYoutubeUrls({
      youtubeUrl: parsed.data.youtubeUrl,
      youtubeUrls: parsed.data.youtubeUrls ?? req.body.youtubeUrls,
    }),
    isPublished: parsed.data.isPublished ?? true,
    images,
  });

  return res.status(201).json({ event });
}

export async function updateEvent(req: Request, res: Response) {
  const parsed = eventSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "Invalid event data", errors: parsed.error.flatten() });
  }

  const event = await Event.findById(req.params.id);
  if (!event) {
    return res.status(404).json({ message: "Past event not found" });
  }

  if (parsed.data.title) event.title = parsed.data.title;
  if (parsed.data.content !== undefined) event.content = parsed.data.content;
  if (
    parsed.data.youtubeUrl !== undefined ||
    parsed.data.youtubeUrls !== undefined ||
    req.body.youtubeUrls !== undefined
  ) {
    event.youtubeUrls = parseYoutubeUrls({
      youtubeUrl: parsed.data.youtubeUrl,
      youtubeUrls: parsed.data.youtubeUrls ?? req.body.youtubeUrls,
    });
  }
  if (parsed.data.isPublished !== undefined) {
    event.isPublished = parsed.data.isPublished;
  }
  if (parsed.data.eventDate !== undefined) {
    event.eventDate = parsed.data.eventDate
      ? new Date(parsed.data.eventDate)
      : null;
  }
  // Keep public URL stable on title edits unless slug is sent explicitly.
  if (parsed.data.slug) {
    const eventId = event._id;
    event.slug = await uniqueSlug(parsed.data.slug, async (value) =>
      Boolean(
        await Event.findOne({ slug: value, _id: { $ne: eventId } })
          .select("_id")
          .lean()
      )
    );
  }

  if (parsed.data.cityId || parsed.data.schoolId) {
    const school = parsed.data.cityId
      ? await ensureDefaultSchool(parsed.data.cityId)
      : await School.findById(parsed.data.schoolId);
    if (!school) {
      return res.status(404).json({
        message: parsed.data.cityId ? "City not found" : "School not found",
      });
    }
    await school.populate("city");
    const city = school.city as unknown as { name: string; state: string };
    event.school = school._id;
    event.schoolName = school.name;
    event.cityName = city.name;
    event.state = city.state;
  }

  const removeIds = parseStringList(
    parsed.data.removeImagePublicIds ?? req.body.removeImagePublicIds
  );
  if (removeIds.length > 0) {
    const keep = [];
    for (const image of event.images) {
      if (removeIds.includes(image.publicId)) {
        await deleteEventOwnedImage(image.publicId);
      } else {
        keep.push(image);
      }
    }
    event.images = keep as typeof event.images;
  }

  const seen = new Set(
    event.images.map((image: { publicId: string }) => image.publicId)
  );

  for (const item of parseLibraryImages(req.body.libraryImages)) {
    if (seen.has(item.publicId)) continue;
    seen.add(item.publicId);
    event.images.push({
      url: item.url,
      publicId: item.publicId,
      alt: item.alt || event.title,
      isBanner: false,
    });
  }

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  for (const file of files) {
    const uploaded = await uploadImageBuffer(
      file.buffer,
      "komal/events",
      file.originalname
    );
    if (seen.has(uploaded.publicId)) continue;
    seen.add(uploaded.publicId);
    event.images.push({
      ...uploaded,
      alt: event.title,
      isBanner: false,
    });
  }

  if (parsed.data.bannerPublicId) {
    const exists = event.images.some(
      (image: { publicId: string }) =>
        image.publicId === parsed.data.bannerPublicId
    );
    if (exists) {
      event.images.forEach((image: { publicId: string; isBanner?: boolean }) => {
        image.isBanner = image.publicId === parsed.data.bannerPublicId;
      });
    }
  } else if (parsed.data.bannerIndex !== undefined && event.images.length > 0) {
    const bannerIndex = Math.min(
      parsed.data.bannerIndex,
      event.images.length - 1
    );
    event.images.forEach((image: { isBanner?: boolean }, index: number) => {
      image.isBanner = index === bannerIndex;
    });
  } else if (
    event.images.length > 0 &&
    !event.images.some((image: { isBanner?: boolean }) => image.isBanner)
  ) {
    event.images[0].isBanner = true;
  }

  await event.save();
  return res.json({ event });
}

export async function deleteEvent(req: Request, res: Response) {
  const event = await Event.findById(req.params.id);
  if (!event) {
    return res.status(404).json({ message: "Past event not found" });
  }

  for (const image of event.images) {
    await deleteEventOwnedImage(image.publicId);
  }
  await event.deleteOne();
  return res.json({ message: "Past event deleted" });
}
