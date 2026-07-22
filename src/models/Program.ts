import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** Priced workshop / pricing cards shown on the public Pricing page. */
const programSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    badge: { type: String, default: "" },
    description: { type: String, default: "" },
    price: { type: String, default: "" },
    compareAtPrice: { type: String, default: "" },
    dateLabel: { type: String, default: "" },
    scheduleLabel: { type: String, default: "" },
    venue: { type: String, default: "" },
    ctaLabel: { type: String, default: "Know More" },
    ctaHref: { type: String, default: "" },
    highlights: [{ type: String, trim: true }],
    coverImage: {
      url: { type: String, default: "" },
      publicId: { type: String, default: "" },
    },
    sortOrder: { type: Number, default: 0 },
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type ProgramDocument = InferSchemaType<typeof programSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Program =
  mongoose.models.Program || mongoose.model("Program", programSchema);
