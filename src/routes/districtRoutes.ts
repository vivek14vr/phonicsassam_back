import { Router } from "express";
import {
  createDistrict,
  deleteDistrict,
  getDistrictBySlug,
  listDistricts,
  listPublishedDistricts,
  updateDistrict,
} from "../controllers/districtController.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

const router = Router();

router.get("/public", listPublishedDistricts);
router.get("/public/:slug", getDistrictBySlug);

router.get("/", requireAuth, listDistricts);
router.post("/", requireAuth, upload.single("coverImage"), createDistrict);
router.put("/:id", requireAuth, upload.single("coverImage"), updateDistrict);
router.delete("/:id", requireAuth, deleteDistrict);

export default router;
