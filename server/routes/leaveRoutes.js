import { Router } from "express";
import { createLeave, getLeaves, updateLeaveStatus } from "../controllers/leaveController.js";
import { protect, protectAdmin } from "../middleware/auth.js";

const leaveRouter = Router();

leaveRouter.post("/", protect, createLeave);                         // POST  /api/leave
leaveRouter.get("/", protect, getLeaves);                            // GET   /api/leave
leaveRouter.patch("/:id", protect, protectAdmin, updateLeaveStatus); // PATCH /api/leave/:id (admin)

export default leaveRouter;
