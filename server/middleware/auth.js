import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { JWT_ALGORITHM } from "../constants/authConfig.js";

// ---------------------------------------------------------------------------
// Vérifie le jeton JWT (en-tête "Authorization: Bearer <token>") et place la session
// dans req.session : { userId, role, email, iat, exp }.
// La clé de signature est lue dans process.env.JWT_SECRET (fichier .env).
// Le rôle et l'e-mail sont relus en base à chaque requête : un changement de rôle ou
// la suppression d'un compte prend effet immédiatement, sans attendre l'expiration du jeton.
// ---------------------------------------------------------------------------
export const protect = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Non autorisé" });
    }
    const token = authHeader.split(" ")[1];

    // Erreur de configuration serveur : à distinguer d'un jeton invalide.
    if (!process.env.JWT_SECRET) {
        console.error("JWT_SECRET manquant dans les variables d'environnement");
        return res.status(500).json({ error: "Configuration serveur invalide" });
    }

    let decoded;
    try {
        // Décodage du jeton (algorithme imposé pour éviter toute substitution d'algorithme).
        decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
    } catch (error) {
        if (error.name === "TokenExpiredError") {
            return res.status(401).json({ error: "Session expirée, veuillez vous reconnecter" });
        }
        return res.status(401).json({ error: "Non autorisé" });
    }

    // Le contenu doit être un objet portant l'identifiant utilisateur (cohérent avec login).
    if (!decoded || typeof decoded !== "object" || !decoded.userId) {
        return res.status(401).json({ error: "Non autorisé" });
    }

    try {
        const user = await User.findById(decoded.userId).select("role email").lean();
        if (!user) return res.status(401).json({ error: "Non autorisé" });

        // Rôle et e-mail à jour (issus de la base) ; userId, iat et exp viennent du jeton.
        req.session = { ...decoded, role: user.role, email: user.email };
    } catch (error) {
        if (error.name === "CastError") return res.status(401).json({ error: "Non autorisé" });
        console.error("Erreur d'authentification :", error);
        return res.status(500).json({ error: "Erreur serveur" });
    }

    // next() est appelé hors des try/catch : une erreur des handlers suivants
    // ne doit pas être confondue avec un jeton invalide.
    return next();
};

// ---------------------------------------------------------------------------
// Réservé aux administrateurs (à placer APRÈS protect).
// ---------------------------------------------------------------------------
export const protectAdmin = (req, res, next) => {
    // Si l'utilisateur n'est même pas authentifié
    if (!req.session?.userId) {
        return res.status(401).json({ error: "Authentification préalable requise" });
    }
    // Seul un utilisateur possédant le rôle ADMIN peut poursuivre la requête.
    if (req.session.role !== "ADMIN") {
        return res.status(403).json({ error: "Accès administrateur requis" });
    }
    return next();
};