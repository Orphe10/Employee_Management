import { Router } from "express";
import { createEmployee, deleteEmployee, getEmployees, updateEmployee } from "../controllers/employeeController.js";
import { protect, protectAdmin } from "../middleware/auth.js";

const employeeRouter = Router();

// Toutes les routes salariés sont réservées aux administrateurs.
employeeRouter.get("/", protect, protectAdmin, getEmployees);          // GET    /api/employees
employeeRouter.post("/", protect, protectAdmin, createEmployee);       // POST   /api/employees
employeeRouter.put("/:id", protect, protectAdmin, updateEmployee);     // PUT    /api/employees/:id
employeeRouter.delete("/:id", protect, protectAdmin, deleteEmployee);  // DELETE /api/employees/:id

export default employeeRouter;
