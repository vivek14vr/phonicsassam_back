import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** School belonging to a city. */
const schoolSchema = new Schema(
  {
    city: {
      type: Schema.Types.ObjectId,
      ref: "City",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: "" },
    isPublished: { type: Boolean, default: true },
    /** Internal compatibility record used by the city-only gallery workflow. */
    isSystemDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

schoolSchema.index({ city: 1, slug: 1 }, { unique: true });
schoolSchema.index(
  { city: 1, isSystemDefault: 1 },
  {
    unique: true,
    partialFilterExpression: { isSystemDefault: true },
  }
);

export type SchoolDocument = InferSchemaType<typeof schoolSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const School =
  mongoose.models.School || mongoose.model("School", schoolSchema);
