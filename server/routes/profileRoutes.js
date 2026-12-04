import { Router } from "express";
import { getProfile, updateProfile } from "../controllers/profileController.js";
import { protect } from "../middleware/auth.js";

const profileRouter = Router();

profileRouter.get("/", protect, getProfile);     // GET /api/profile
profileRouter.put("/", protect, updateProfile);  // PUT /api/profile

export default profileRouter;
