import { Router } from "express"
import { changePassword, login, session } from "../controllers/authController.js";
import { protect } from "../middleware/auth.js";

const authRouter = Router();

// POST /api/auth/login  (le chemin était "/", d'où le 404 sur /api/auth/login)
authRouter.post("/login", login);

// GET /api/auth/session  (protect vérifie le jeton et renseigne req.session)
authRouter.get("/session", protect, session);

// POST /api/auth/change-password  (le contrôleur lit un corps de requête : POST, pas GET)
authRouter.post("/change-password", protect, changePassword);

export default authRouter;