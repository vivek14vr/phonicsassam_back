import { Router } from "express";
import {
  createEvent,
  deleteEvent,
  getEventById,
  getEventBySlug,
  listEvents,
  listGalleryMeta,
  listGalleryPlaces,
  listPublishedEvents,
  updateEvent,
} from "../controllers/eventController.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

const router = Router();

router.get("/public", listPublishedEvents);
router.get("/public/places", listGalleryPlaces);
router.get("/public/meta", listGalleryMeta);
router.get("/public/:slug", getEventBySlug);

router.get("/", requireAuth, listEvents);
router.get("/:id", requireAuth, getEventById);
router.post("/", requireAuth, upload.array("images", 30), createEvent);
router.put("/:id", requireAuth, upload.array("images", 30), updateEvent);
router.delete("/:id", requireAuth, deleteEvent);

export default router;
