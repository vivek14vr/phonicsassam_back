import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** Place/city where training happened (e.g. Munger). */
const citySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    state: { type: String, required: true, trim: true, index: true },
    description: { type: String, default: "" },
    coverImage: {
      url: { type: String, default: "" },
      publicId: { type: String, default: "" },
    },
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type CityDocument = InferSchemaType<typeof citySchema> & {
  _id: mongoose.Types.ObjectId;
};

export const City = mongoose.models.City || mongoose.model("City", citySchema);
