import mongoose, { Schema, type InferSchemaType } from "mongoose";

const districtSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: "" },
    coverImage: {
      url: { type: String, default: "" },
      publicId: { type: String, default: "" },
    },
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type DistrictDocument = InferSchemaType<typeof districtSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const District =
  mongoose.models.District || mongoose.model("District", districtSchema);
