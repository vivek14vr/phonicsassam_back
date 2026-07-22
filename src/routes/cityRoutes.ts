import { Router } from "express";
import {
  createCity,
  deleteCity,
  getCityBySlug,
  listCities,
  listPublishedCities,
  updateCity,
} from "../controllers/cityController.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

const router = Router();

router.get("/public", listPublishedCities);
router.get("/public/:slug", getCityBySlug);

router.get("/", requireAuth, listCities);
router.post("/", requireAuth, upload.single("coverImage"), createCity);
router.put("/:id", requireAuth, upload.single("coverImage"), updateCity);
router.delete("/:id", requireAuth, deleteCity);

export default router;
