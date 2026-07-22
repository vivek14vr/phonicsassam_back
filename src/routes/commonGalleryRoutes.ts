import { Router } from "express";
import {
  createCommonGalleryImages,
  deleteCommonGalleryImage,
  listCommonGallery,
  listPublicCommonGallery,
  listRandomCommonGallery,
  updateCommonGalleryImage,
} from "../controllers/commonGalleryController.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

const router = Router();

router.get("/public", listPublicCommonGallery);
router.get("/public/random", listRandomCommonGallery);

router.get("/", requireAuth, listCommonGallery);
router.post(
  "/",
  requireAuth,
  upload.array("images", 30),
  createCommonGalleryImages
);
router.put("/:id", requireAuth, updateCommonGalleryImage);
router.delete("/:id", requireAuth, deleteCommonGalleryImage);

export default router;
