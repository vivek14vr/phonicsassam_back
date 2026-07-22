import { Router } from "express";
import { listMedia, uploadMedia } from "../controllers/mediaController.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

const router = Router();

router.get("/", requireAuth, listMedia);
router.post("/", requireAuth, upload.single("image"), uploadMedia);

export default router;
