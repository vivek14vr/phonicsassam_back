import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** Downloadable PDF shared with teachers. */
const resourceSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: "", trim: true, maxlength: 600 },
    url: { type: String, required: true },
    publicId: { type: String, required: true, unique: true },
    fileName: { type: String, required: true, trim: true },
    fileSize: { type: Number, required: true, min: 1 },
    mimeType: { type: String, default: "application/pdf" },
    isPublished: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

resourceSchema.index({ isPublished: 1, createdAt: -1 });

export type ResourceDocument = InferSchemaType<typeof resourceSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Resource =
  mongoose.models.Resource || mongoose.model("Resource", resourceSchema);
