import mongoose, { Schema, type InferSchemaType } from "mongoose";

const imageSchema = new Schema(
  {
    url: { type: String, default: "" },
    publicId: { type: String, default: "" },
    alt: { type: String, default: "" },
  },
  { _id: false }
);

const placeChipSchema = new Schema(
  {
    name: { type: String, default: "" },
    count: { type: String, default: "" },
    galleryTitle: { type: String, default: "" },
    gallerySubtitle: { type: String, default: "" },
    photoCountLabel: { type: String, default: "" },
    images: { type: [imageSchema], default: [] },
  },
  { _id: false }
);

/** Editable homepage hero gallery card (right-side showcase). */
const heroShowcaseSchema = new Schema(
  {
    brandEyebrow: { type: String, default: "Sketchy Phonics" },
    title: { type: String, default: "Past event galleries" },
    badgeLabel: { type: String, default: "Public" },
    galleryTitle: { type: String, default: "Assam Workshop 2025" },
    gallerySubtitle: {
      type: String,
      default: "Guwahati · Govt. Girls High School",
    },
    photoCountLabel: { type: String, default: "142 photos" },
    /** Default mosaic when no place is selected / place has no images. */
    mosaicImages: { type: [imageSchema], default: [] },
    places: {
      type: [placeChipSchema],
      default: [
        { name: "Assam", count: "48 events", images: [] },
        { name: "Maharashtra", count: "36 events", images: [] },
        { name: "Rajasthan", count: "22 events", images: [] },
      ],
    },
    browseEyebrow: { type: String, default: "Browse by" },
    browseLabel: { type: String, default: "State · City · School · Year" },
    browseCtaLabel: { type: String, default: "Open" },
    browseCtaHref: { type: String, default: "/galleries" },
    featuredEyebrow: { type: String, default: "Featured event" },
    featuredTitle: { type: String, default: "Phonics Training Day" },
    featuredDescription: {
      type: String,
      default:
        "Classroom moments from teacher training across government schools.",
    },
  },
  { _id: false }
);

const siteSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    heroShowcase: { type: heroShowcaseSchema, default: () => ({}) },
  },
  { timestamps: true }
);

export type SiteSettingsDocument = InferSchemaType<typeof siteSettingsSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SiteSettings =
  mongoose.models.SiteSettings ||
  mongoose.model("SiteSettings", siteSettingsSchema);

export const DEFAULT_HERO_SHOWCASE = {
  brandEyebrow: "Sketchy Phonics",
  title: "Past event galleries",
  badgeLabel: "Public",
  galleryTitle: "Assam Workshop 2025",
  gallerySubtitle: "Guwahati · Govt. Girls High School",
  photoCountLabel: "142 photos",
  mosaicImages: [] as { url: string; publicId: string; alt: string }[],
  places: [
    {
      name: "Assam",
      count: "48 events",
      galleryTitle: "Assam Workshop 2025",
      gallerySubtitle: "Guwahati · Govt. Girls High School",
      photoCountLabel: "142 photos",
      images: [] as { url: string; publicId: string; alt: string }[],
    },
    {
      name: "Maharashtra",
      count: "36 events",
      galleryTitle: "Maharashtra Training",
      gallerySubtitle: "Mumbai · Municipal School",
      photoCountLabel: "98 photos",
      images: [] as { url: string; publicId: string; alt: string }[],
    },
    {
      name: "Rajasthan",
      count: "22 events",
      galleryTitle: "Rajasthan Workshop",
      gallerySubtitle: "Jaipur · Govt. School",
      photoCountLabel: "64 photos",
      images: [] as { url: string; publicId: string; alt: string }[],
    },
  ],
  browseEyebrow: "Browse by",
  browseLabel: "State · City · School · Year",
  browseCtaLabel: "Open",
  browseCtaHref: "/galleries",
  featuredEyebrow: "Featured event",
  featuredTitle: "Phonics Training Day",
  featuredDescription:
    "Classroom moments from teacher training across government schools.",
};
