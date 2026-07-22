import { Router } from "express";
import {
  createSchool,
  deleteSchool,
  listSchools,
  listSchoolsByCity,
  updateSchool,
} from "../controllers/schoolController.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.get("/", requireAuth, listSchools);
router.get("/city/:cityId", requireAuth, listSchoolsByCity);
router.post("/", requireAuth, createSchool);
router.put("/:id", requireAuth, updateSchool);
router.delete("/:id", requireAuth, deleteSchool);

export default router;
