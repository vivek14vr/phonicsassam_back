import type { Types } from "mongoose";
import { City } from "../models/City.js";
import { School } from "../models/School.js";

const DEFAULT_SCHOOL_NAME = "Default School";
const DEFAULT_SCHOOL_SLUG = "_default-location";

/**
 * Keep the existing Event -> School relationship intact while presenting a
 * city-only workflow to administrators and visitors.
 */
export async function ensureDefaultSchool(cityId: Types.ObjectId | string) {
  const city = await City.findById(cityId).select("_id");
  if (!city) return null;

  return School.findOneAndUpdate(
    { city: city._id, isSystemDefault: true },
    {
      $setOnInsert: {
        city: city._id,
        name: DEFAULT_SCHOOL_NAME,
        slug: DEFAULT_SCHOOL_SLUG,
        description: "Internal location record",
        isPublished: false,
        isSystemDefault: true,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

/** Idempotent startup backfill for cities created before the city-only flow. */
export async function ensureDefaultSchools() {
  const cities = await City.find().select("_id").lean();
  for (const city of cities) {
    await ensureDefaultSchool(city._id);
  }
}
