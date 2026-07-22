import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** Finished / past event gallery with photos — belongs to a school. */
const eventSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    content: { type: String, default: "" },
    school: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    /** Denormalized from city/school for fast gallery filters. */
    state: { type: String, required: true, trim: true, index: true },
    cityName: { type: String, required: true, trim: true, index: true },
    schoolName: { type: String, required: true, trim: true, index: true },
    eventDate: { type: Date, default: null, index: true },
    youtubeUrls: [{ type: String, trim: true }],
    images: [
      {
        url: { type: String, required: true },
        publicId: { type: String, required: true },
        alt: { type: String, default: "" },
        isBanner: { type: Boolean, default: false },
      },
    ],
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type EventDocument = InferSchemaType<typeof eventSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Event =
  mongoose.models.Event || mongoose.model("Event", eventSchema);
