import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import connectDB from "./config/db.js";
import { serve } from "inngest/express";
import { inngest, functions } from "./inngest/index.js";
import attendanceRouter from "./routes/attendanceRoutes.js";
import authRouter from "./routes/authRoutes.js";
import dashboardRouter from "./routes/dashboardRoutes.js";
import employeeRouter from "./routes/employeeRoutes.js";
import leaveRouter from "./routes/leaveRoutes.js";
import payslipRouter from "./routes/payslipRoutes.js";
import profileRouter from "./routes/profileRoutes.js";

const app = express();

// CORS_ORIGIN (facultatif) : liste d'origines séparées par des virgules,
// ex. "https://mon-front.vercel.app,http://localhost:5173". Absent => comportement par défaut.
const origines = (process.env.CORS_ORIGIN || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
app.use(origines.length ? cors({ origin: origines }) : cors());
app.use(express.json());
// Lit les formulaires envoyés en FormData (multipart) : requis par le formulaire des salariés.
// Sans lui, req.body reste vide et la création échoue (« Champs obligatoires manquants »).
app.use(multer().none());

// Route d'accueil : répond sans base de données (utile pour vérifier le déploiement).
app.get("/", (req, res) => res.send("Server is live!"));

// Connexion MongoDB à la demande (réutilisée si déjà ouverte).
app.use(async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (error) {
        console.error("Database connection failed:", error.message);
        res.status(503).json({ error: "Base de données indisponible" });
    }
});

app.use("/api/inngest", serve({ client: inngest, functions }));
app.use("/api/auth", authRouter);
app.use("/api/employees", employeeRouter);
app.use("/api/profile", profileRouter);
app.use("/api/attendance", attendanceRouter);
app.use("/api/leave", leaveRouter);
app.use("/api/payslips", payslipRouter);
app.use("/api/dashboard", dashboardRouter);

app.use((req, res) => res.status(404).json({ error: "Route introuvable" }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (err?.type === "entity.parse.failed") {
        return res.status(400).json({ error: "Corps de requête JSON invalide" });
    }
    console.error("Erreur non gérée :", err);
    res.status(500).json({ error: "Erreur interne du serveur" });
});

// Démarrage local uniquement : sur Vercel, l'application est exportée, pas lancée.
if (!process.env.VERCEL) {
    const PORT = process.env.PORT || 4000;
    connectDB()
        .catch((error) => console.error("Database connection failed:", error.message))
        .then(() => app.listen(PORT, () => console.log(`Server running on port ${PORT}`)));
}

export default app;