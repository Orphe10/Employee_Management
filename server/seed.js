import "dotenv/config.js";
import crypto from "crypto";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import connectDB from "./config/db.js";
import User from "./models/User.js";
import { EMAIL_COLLATION, PASSWORD_MIN_LENGTH, SALT_ROUNDS } from "./constants/authConfig.js";

// Création du compte administrateur initial.
// - E-mail : variable d'environnement ADMIN_EMAIL (la même que celle utilisée par les emails Inngest).
// - Mot de passe : variable ADMIN_PASSWORD si elle est définie, sinon un mot de passe
//   temporaire aléatoire est généré et affiché une seule fois.
async function registerAdmin() {
    let codeSortie = 0;

    try {
        // E-mail stocké en minuscules, comme pour les comptes créés via l'application.
        const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
        if (!adminEmail) {
            console.error("Variable d'environnement ADMIN_EMAIL manquante");
            codeSortie = 1;
            return;
        }

        const motDePasseFourni = process.env.ADMIN_PASSWORD;
        if (motDePasseFourni !== undefined && motDePasseFourni.length < PASSWORD_MIN_LENGTH) {
            console.error(`ADMIN_PASSWORD doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`);
            codeSortie = 1;
            return;
        }

        await connectDB();

        const existingAdmin = await User.findOne({ email: adminEmail }).collation(EMAIL_COLLATION);
        if (existingAdmin) {
            // Cas normal si le seed a déjà été exécuté : ce n'est pas une erreur.
            console.log("L'utilisateur existe déjà avec le rôle :", existingAdmin.role);
            return;
        }

        const motDePasse = motDePasseFourni || crypto.randomBytes(12).toString("base64url");
        const hashedPassword = await bcrypt.hash(motDePasse, SALT_ROUNDS);

        const admin = await User.create({
            email: adminEmail,
            password: hashedPassword,
            role: "ADMIN",
        });

        console.log("Compte administrateur créé");
        console.log("\nE-mail :", admin.email);
        if (!motDePasseFourni) {
            console.log("Mot de passe temporaire :", motDePasse);
            console.log("\nChangez ce mot de passe après la première connexion.");
        } else {
            console.log("Mot de passe : celui défini dans ADMIN_PASSWORD");
        }
    } catch (error) {
        console.error("Échec du seed :", error);
        codeSortie = 1;
    } finally {
        // Ferme la connexion pour que le processus se termine proprement, avec le bon code de sortie.
        try {
            await mongoose.disconnect();
        } catch {
            // Déconnexion impossible : sans importance, le processus se termine.
        }
        process.exit(codeSortie);
    }
}

registerAdmin();