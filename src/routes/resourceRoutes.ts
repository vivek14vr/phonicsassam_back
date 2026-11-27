import { Router } from "express";
import {
  createResource,
  deleteResource,
  downloadResource,
  listPublicResources,
  listResources,
  updateResource,
} from "../controllers/resourceController.js";
import { requireAuth } from "../middleware/auth.js";
import { pdfUpload } from "../middleware/upload.js";

const router = Router();

router.get("/public", listPublicResources);
router.get("/public/:id/download", downloadResource);

router.get("/", requireAuth, listResources);
router.post("/", requireAuth, pdfUpload.single("file"), createResource);
router.put("/:id", requireAuth, updateResource);
router.delete("/:id", requireAuth, deleteResource);

export default router;
