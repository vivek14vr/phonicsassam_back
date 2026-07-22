import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** Shared common gallery images — not tied to city/school. */
const commonGalleryImageSchema = new Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true, unique: true },
    alt: { type: String, default: "" },
    sortOrder: { type: Number, default: 0, index: true },
    isPublished: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export type CommonGalleryImageDocument = InferSchemaType<
  typeof commonGalleryImageSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export const CommonGalleryImage =
  mongoose.models.CommonGalleryImage ||
  mongoose.model("CommonGalleryImage", commonGalleryImageSchema);
