import Employee from "../models/Employee.js";


import { formatDateJourneeLongue, formatMontant } from "../utils/formatDate.js";

// Récupérer le profil de l'utilisateur connecté (salarié ou administrateur)
// GET /api/profile
export const getProfile = async (req, res) => {
    try {
        const session = req.session;

        // Vérifie que la session existe bien
        if (!session?.userId) {
            return res.status(401).json({ error: "Session non valide ou expirée" });
        }

        // Recherche de la fiche salarié liée à l'identifiant du compte
        const employee = await Employee.findOne({ userId: session.userId }).lean();

        if (!employee) {
            // L'administrateur n'a pas de fiche salarié : profil administrateur par défaut.
            if (session.role === "ADMIN") {
                return res.json({
                    firstName: "Admin",
                    lastName: "",
                    email: session.email,
                });
            }
            // Un compte salarié sans fiche est une anomalie : on ne le présente pas comme admin.
            return res.status(404).json({ error: "Profil employé introuvable" });
        }

        // Champs bruts conservés + date d'embauche formatée (français, fuseau métier).
        return res.json({
            ...employee,
            joinDateFormatee: formatDateJourneeLongue(employee.joinDate),
            basicSalaryFormate: formatMontant(employee.basicSalary),
            allowancesFormate: formatMontant(employee.allowances),
            deductionsFormate: formatMontant(employee.deductions),
        });
    } catch (error) {
        console.error("Erreur lecture profil :", error);
        // Correction : l'erreur était renvoyée avec le statut 200.
        return res.status(500).json({ error: "Impossible de récupérer le profil" });
    }
};

// Update profile
// PUT /api/profile
export const updateProfile = async (req, res) => {
    try {
        const session = req.session;

        // Vérifie que la session existe bien
        if (!session?.userId) {
            return res.status(401).json({ error: "Session non valide ou expirée" });
        }

        const employee = await Employee.findOne({ userId: session.userId }).select("_id isDeleted");
        if (!employee) return res.status(404).json({ error: "Employé introuvable" });

        // Interdiction de modification si le compte est désactivé (soft delete)
        if (employee.isDeleted) {
            return res.status(403).json({ error: "Votre compte est désactivé. Vous ne pouvez pas mettre à jour votre profil." });
        }

        // Seule la biographie est modifiable par le salarié (aucun champ sensible n'est accepté).
        const { bio } = req.body ?? {};
        if (typeof bio !== "string") {
            return res.status(400).json({ error: "Biographie invalide" });
        }

        await Employee.findByIdAndUpdate(employee._id, { bio: bio.trim() }, { runValidators: true });
        return res.json({ success: true });
    } catch (error) {
        console.error("Erreur mise à jour profil :", error);
        // Correction : l'erreur était renvoyée avec le statut 200.
        return res.status(500).json({ error: "Échec de la mise à jour du profil" });
    }
};