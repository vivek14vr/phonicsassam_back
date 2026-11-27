import bcrypt from "bcryptjs";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import morgan from "morgan";
import path from "node:path";
import { connectDB } from "./config/db.js";
import { Admin } from "./models/Admin.js";
import authRoutes from "./routes/authRoutes.js";
import cityRoutes from "./routes/cityRoutes.js";
import commonGalleryRoutes from "./routes/commonGalleryRoutes.js";
import eventRoutes from "./routes/eventRoutes.js";
import mediaRoutes from "./routes/mediaRoutes.js";
import programRoutes from "./routes/programRoutes.js";
import resourceRoutes from "./routes/resourceRoutes.js";
import schoolRoutes from "./routes/schoolRoutes.js";
import settingsRoutes from "./routes/settingsRoutes.js";
import { ensureSiteSettings } from "./controllers/settingsController.js";
import { isS3Configured, serveStoredImage } from "./utils/s3Storage.js";
import { ensureDefaultSchools } from "./utils/defaultSchool.js";

dotenv.config({ override: true });

const app = express();
const port = Number(process.env.PORT || 5000);

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));
app.use("/uploads", serveStoredImage);
app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    storage: isS3Configured() ? "s3" : "local",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/cities", cityRoutes);
app.use("/api/schools", schoolRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/common-gallery", commonGalleryRoutes);
app.use("/api/programs", programRoutes);
app.use("/api/resources", resourceRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/media", mediaRoutes);

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error(err);
    if (err.name === "MulterError") {
      return res.status(400).json({
        message:
          "code" in err && err.code === "LIMIT_FILE_SIZE"
            ? "Uploaded file is too large"
            : err.message,
      });
    }
    res.status(500).json({ message: err.message || "Internal server error" });
  }
);

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL || "admin@example.com";
  const password = process.env.ADMIN_PASSWORD || "admin123";
  const existing = await Admin.findOne({ email });
  if (existing) return;

  const hashed = await bcrypt.hash(password, 10);
  await Admin.create({ email, password: hashed, name: "Admin" });
  console.log(`Seeded admin user: ${email}`);
}

async function start() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error("MONGODB_URI is required");
  }
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }

  await connectDB(mongoUri);
  await seedAdmin();
  await ensureDefaultSchools();
  await ensureSiteSettings();

  app.listen(port, () => {
    console.log(`API running on http://localhost:${port}`);
    console.log(
      `Asset storage: ${isS3Configured() ? "Amazon S3" : "local ./uploads"}`
    );
  });
}

start().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
