import { Router } from "express";
import { createPayslip, getPayslips, getPayslipsById } from "../controllers/paylipController.js";
import { protect, protectAdmin } from "../middleware/auth.js";

const payslipRouter = Router();

payslipRouter.post("/", protect, protectAdmin, createPayslip); // POST /api/payslips (admin)
payslipRouter.get("/", protect, getPayslips);                  // GET  /api/payslips
payslipRouter.get("/:id", protect, getPayslipsById);           // GET  /api/payslips/:id

export default payslipRouter;
