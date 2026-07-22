import { Router } from "express";
import {
  getPublicSettings,
  getSettings,
  updateSettings,
} from "../controllers/settingsController.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

const router = Router();

router.get("/public", getPublicSettings);
router.get("/", requireAuth, getSettings);
router.put(
  "/",
  requireAuth,
  upload.array("mosaicImages", 6),
  updateSettings
);

export default router;
