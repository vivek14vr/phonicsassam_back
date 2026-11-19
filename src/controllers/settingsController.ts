import type { Request, Response } from "express";
import { z } from "zod";
import {
  DEFAULT_HERO_SHOWCASE,
  SiteSettings,
} from "../models/SiteSettings.js";
import { deleteImage, uploadImageBuffer } from "../utils/s3Storage.js";

const imageRefSchema = z.object({
  url: z.string(),
  publicId: z.string().optional(),
  alt: z.string().optional(),
});

const placeSchema = z.object({
  name: z.string(),
  count: z.string().optional(),
  galleryTitle: z.string().optional(),
  gallerySubtitle: z.string().optional(),
  photoCountLabel: z.string().optional(),
  images: z.array(imageRefSchema).optional(),
});

const heroSchema = z.object({
  brandEyebrow: z.string().optional(),
  title: z.string().optional(),
  badgeLabel: z.string().optional(),
  galleryTitle: z.string().optional(),
  gallerySubtitle: z.string().optional(),
  photoCountLabel: z.string().optional(),
  places: z.union([z.array(placeSchema), z.string()]).optional(),
  browseEyebrow: z.string().optional(),
  browseLabel: z.string().optional(),
  browseCtaLabel: z.string().optional(),
  browseCtaHref: z.string().optional(),
  featuredEyebrow: z.string().optional(),
  featuredTitle: z.string().optional(),
  featuredDescription: z.string().optional(),
  removeMosaicPublicIds: z.union([z.array(z.string()), z.string()]).optional(),
});

function parsePlaceImages(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const img = item as { url?: string; publicId?: string; alt?: string };
      if (!img.url) return null;
      return {
        url: String(img.url),
        publicId: String(img.publicId || ""),
        alt: String(img.alt || ""),
      };
    })
    .filter((item): item is { url: string; publicId: string; alt: string } =>
      Boolean(item)
    )
    .slice(0, 6);
}

function parsePlaces(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") {
          try {
            return JSON.parse(item) as Record<string, unknown>;
          } catch {
            return null;
          }
        }
        return item as Record<string, unknown>;
      })
      .filter((item): item is Record<string, unknown> => Boolean(item))
      .map((item) => ({
        name: String(item.name || "").trim(),
        count: String(item.count || "").trim(),
        galleryTitle: String(item.galleryTitle || "").trim(),
        gallerySubtitle: String(item.gallerySubtitle || "").trim(),
        photoCountLabel: String(item.photoCountLabel || "").trim(),
        images: parsePlaceImages(item.images),
      }))
      .filter((item) => item.name);
  }

  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsePlaces(parsed);
    } catch {
      return null;
    }
  }

  return null;
}

function parseIdList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      return value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return [];
}

const LEGACY_LOCATION_LABELS: Record<string, string> = {
  "Guwahati · Govt. Girls High School": "Guwahati, Assam",
  "Mumbai · Municipal School": "Mumbai, Maharashtra",
  "Jaipur · Govt. School": "Jaipur, Rajasthan",
};

async function migrateLegacySchoolLabels(
  settings: Awaited<ReturnType<typeof SiteSettings.findOne>>
) {
  if (!settings?.heroShowcase) return;

  const hero = settings.heroShowcase as unknown as {
    gallerySubtitle?: string;
    browseLabel?: string;
    places?: { gallerySubtitle?: string }[];
  };
  let changed = false;

  const defaultReplacement = hero.gallerySubtitle
    ? LEGACY_LOCATION_LABELS[hero.gallerySubtitle]
    : undefined;
  if (defaultReplacement) {
    hero.gallerySubtitle = defaultReplacement;
    changed = true;
  }

  for (const place of hero.places ?? []) {
    const replacement = place.gallerySubtitle
      ? LEGACY_LOCATION_LABELS[place.gallerySubtitle]
      : undefined;
    if (replacement) {
      place.gallerySubtitle = replacement;
      changed = true;
    }
  }

  if (hero.browseLabel === "State · City · School · Year") {
    hero.browseLabel = "State · City · Year";
    changed = true;
  }

  if (changed) {
    settings.markModified("heroShowcase");
    await settings.save();
    console.log("Migrated homepage showcase to city-only location labels");
  }
}

export async function ensureSiteSettings() {
  let settings = await SiteSettings.findOne({ key: "default" });
  if (!settings) {
    settings = await SiteSettings.create({
      key: "default",
      heroShowcase: DEFAULT_HERO_SHOWCASE,
    });
    console.log("Seeded default site settings (homepage showcase)");
  }
  await migrateLegacySchoolLabels(settings);
  return settings;
}

export async function getPublicSettings(_req: Request, res: Response) {
  const settings = await ensureSiteSettings();
  return res.json({
    heroShowcase: settings.heroShowcase ?? DEFAULT_HERO_SHOWCASE,
  });
}

export async function getSettings(_req: Request, res: Response) {
  const settings = await ensureSiteSettings();
  return res.json({
    settings: {
      id: settings._id,
      key: settings.key,
      heroShowcase: settings.heroShowcase ?? DEFAULT_HERO_SHOWCASE,
      updatedAt: settings.updatedAt,
    },
  });
}

export async function updateSettings(req: Request, res: Response) {
  const parsed = heroSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid homepage showcase data",
      errors: parsed.error.flatten(),
    });
  }

  const settings = await ensureSiteSettings();
  const currentRaw = settings.heroShowcase as
    | (typeof DEFAULT_HERO_SHOWCASE & { toObject?: () => typeof DEFAULT_HERO_SHOWCASE })
    | null
    | undefined;
  const current = {
    ...DEFAULT_HERO_SHOWCASE,
    ...(typeof currentRaw?.toObject === "function"
      ? currentRaw.toObject()
      : currentRaw ?? {}),
  };

  const data = parsed.data;
  const next = {
    ...current,
    brandEyebrow: data.brandEyebrow ?? current.brandEyebrow,
    title: data.title ?? current.title,
    badgeLabel: data.badgeLabel ?? current.badgeLabel,
    galleryTitle: data.galleryTitle ?? current.galleryTitle,
    gallerySubtitle: data.gallerySubtitle ?? current.gallerySubtitle,
    photoCountLabel: data.photoCountLabel ?? current.photoCountLabel,
    browseEyebrow: data.browseEyebrow ?? current.browseEyebrow,
    browseLabel: data.browseLabel ?? current.browseLabel,
    browseCtaLabel: data.browseCtaLabel ?? current.browseCtaLabel,
    browseCtaHref: data.browseCtaHref ?? current.browseCtaHref,
    featuredEyebrow: data.featuredEyebrow ?? current.featuredEyebrow,
    featuredTitle: data.featuredTitle ?? current.featuredTitle,
    featuredDescription:
      data.featuredDescription ?? current.featuredDescription,
    places: parsePlaces(data.places ?? req.body.places) ?? current.places,
    mosaicImages: [...(current.mosaicImages || [])],
  };

  const removeIds = parseIdList(
    data.removeMosaicPublicIds ?? req.body.removeMosaicPublicIds
  );
  if (removeIds.length) {
    const keep = [];
    for (const image of next.mosaicImages) {
      if (image.publicId && removeIds.includes(image.publicId)) {
        await deleteImage(image.publicId).catch(() => undefined);
      } else {
        keep.push(image);
      }
    }
    next.mosaicImages = keep;
  }

  const files = (req.files as Express.Multer.File[] | undefined) || [];
  for (const file of files.slice(0, Math.max(0, 6 - next.mosaicImages.length))) {
    const uploaded = await uploadImageBuffer(
      file.buffer,
      "komal/homepage",
      file.originalname
    );
    next.mosaicImages.push({
      url: uploaded.url,
      publicId: uploaded.publicId,
      alt: "",
    });
  }

  if (next.mosaicImages.length > 6) {
    next.mosaicImages = next.mosaicImages.slice(0, 6);
  }

  settings.heroShowcase = next;
  await settings.save();

  return res.json({
    settings: {
      id: settings._id,
      key: settings.key,
      heroShowcase: settings.heroShowcase,
      updatedAt: settings.updatedAt,
    },
  });
}
