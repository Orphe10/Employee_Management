import { Router } from "express";
import { protect, protectAdmin } from "../middleware/auth.js";
import { clockInOut, getAnomalies, getAttendance, regulariserPresence } from "../controllers/attendanceController.js";



const attendanceRouter = Router();

attendanceRouter.post("/", protect, clockInOut);     // POST  /api/attendance (pointage arrivée / départ)
attendanceRouter.get("/", protect, getAttendance);   // GET   /api/attendance

// Administrateur : anomalies de pointage (« /anomalies » déclaré AVANT les routes avec :id).
attendanceRouter.get("/anomalies", protect, protectAdmin, getAnomalies);                      // GET   /api/attendance/anomalies
attendanceRouter.patch("/:id/regulariser", protect, protectAdmin, regulariserPresence);       // PATCH /api/attendance/:id/regulariser


export default attendanceRouter;
