import { Router } from "express";
import {
  createProgram,
  deleteProgram,
  getProgramBySlug,
  listPrograms,
  listPublishedPrograms,
  updateProgram,
} from "../controllers/programController.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

const router = Router();

router.get("/public", listPublishedPrograms);
router.get("/public/:slug", getProgramBySlug);

router.get("/", requireAuth, listPrograms);
router.post("/", requireAuth, upload.single("coverImage"), createProgram);
router.put("/:id", requireAuth, upload.single("coverImage"), updateProgram);
router.delete("/:id", requireAuth, deleteProgram);

export default router;
